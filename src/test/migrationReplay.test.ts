import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { extractQueries } from "./support/contract/extractQueries";

/**
 * Can the database be rebuilt from the migrations in this repo?
 *
 * The in-memory backend and the static schema check both take the *current*
 * schema as given. Neither can tell you whether the history that produced it
 * still replays — and a migration set that only works against the one database
 * it grew on is a disaster-recovery problem, a new-environment problem and a
 * local-development problem, all of which stay invisible until someone tries.
 *
 * Needs a PostgreSQL server. Skipped with a clear message when DATABASE_URL is
 * unset, so a normal `npm test` is unaffected; CI runs it against a service
 * container, where it is mandatory.
 */

const DATABASE_URL = process.env.DATABASE_URL;
const REPO_ROOT = resolve(__dirname, "../..");

interface BuildResult {
  total: number;
  failures: Array<{ file: string; error: string }>;
  tables: string[];
  columns: Record<string, string[]>;
}

/**
 * There is no allowance list any more, and that is the point.
 *
 * There used to be two: migrations that were permitted to fail, and tables a
 * rebuilt database was permitted to be missing. Both are now empty, so the
 * assertions below are flat — every migration replays, and every table and
 * column the app names is there afterwards.
 *
 * How the last of it went, because the shape of the bug is worth keeping:
 *
 * - Fourteen failures were the platform re-emitting an already-authored
 *   migration under a fresh hashed filename. Two files created the same
 *   objects and whichever ran second always failed. Byte-equivalent
 *   re-emissions were deleted; three were *later* snapshots carrying schema
 *   the authored original predates, so that schema was recovered explicitly in
 *   20260816090000_recover_stranded_schema.sql before the duplicates went.
 *
 * - The last two referenced `processed_videos` and `review_streaks`, tables
 *   the platform dashboard created and no migration ever did. They are now
 *   authored in 20260529150400_recover_untracked_schema.sql, dated to land
 *   just before the migrations that need them.
 *
 * - Which immediately exposed a third: with those two no longer aborting
 *   20260529150401 at section 8, section 9 could run for the first time and
 *   failed on `lessons.status`, a column that did not exist until three months
 *   later in the recovery migration. Hoisted into the same new file.
 *
 * That last one is why this test now checks columns as well as tables. It used
 * to record missing TABLES, while `schemaContract` reads the app's queries
 * against the committed types file — which describes the database as it *is*,
 * not as the migrations rebuild it. A missing COLUMN fell between the two, and
 * `lessons.dialect_module` and `lessons.status` both landed in that gap.
 */
const inventory = extractQueries();

/**
 * Identifiers PostgREST accepts where a column goes but which are not columns —
 * aggregate syntax and the `count` pseudo-column on an embed. Same list as
 * `schemaContract`, for the same reason.
 */
const NOT_COLUMNS = new Set(["count", "sum", "avg", "min", "max"]);

/**
 * The one relation a correct replay is allowed not to have.
 *
 * 20260812160000 creates `content_embeddings` inside a guard on the pgvector
 * extension, which a stock Postgres does not carry. Absent here means the guard
 * worked; it is not the same thing as schema that was never migrated.
 */
const EXTENSION_GUARDED = new Set(["content_embeddings"]);

describe.skipIf(!DATABASE_URL)("migration replay", () => {
  let result: BuildResult;

  beforeAll(() => {
    const output = execFileSync("node", [resolve(REPO_ROOT, "contract/build.mjs")], {
      encoding: "utf8",
      env: process.env,
      maxBuffer: 32 * 1024 * 1024,
    });
    result = JSON.parse(output) as BuildResult;
  }, 300_000);

  it("applies the prelude and reaches every migration", () => {
    expect(result.total).toBeGreaterThan(130);
  });

  it("builds the schema the app expects", () => {
    // The bulk of the work does replay: this is a floor on how much of the
    // schema a rebuilt database actually gets.
    expect(result.tables.length).toBeGreaterThan(90);
    expect(result.tables).toContain("profiles");
    expect(result.tables).toContain("user_vocabulary");
    expect(result.tables).toContain("word_reviews");
  });

  it("replays every migration without a failure", () => {
    expect(
      result.failures,
      `Migrations that do not replay from scratch:\n` +
        result.failures.map((failure) => `  ${failure.file}: ${failure.error}`).join("\n") +
        `\n\nThere is no allowance list. A migration that only applies to the ` +
        `database it grew on is the bug, not the pin.`,
    ).toEqual([]);
  });

  it("creates every table the app queries", () => {
    // Keyed off the column map rather than `result.tables`, because that comes
    // from pg_tables and the app queries views too — `leaderboard_profiles` is
    // one, and it reads like any other table from the client.
    const present = new Set(Object.keys(result.columns));
    const missing = [...inventory.tables.values()]
      .filter((usage) => !present.has(usage.table) && !EXTENSION_GUARDED.has(usage.table))
      .map((usage) => `${usage.table} (from ${[...usage.locations].slice(0, 2).join(", ")})`);

    expect(
      missing,
      `The app queries these tables and a rebuilt database would not have them.`,
    ).toEqual([]);
  });

  it("creates every column the app names", () => {
    // The check the table list could not make. `lessons.status` was absent from
    // a rebuilt database for three months without anything noticing, because
    // the table it belongs to was there all along.
    const problems: string[] = [];

    for (const usage of inventory.tables.values()) {
      const columns = result.columns[usage.table];
      if (!columns) continue; // absent tables are the previous test's business
      const has = new Set(columns);

      for (const column of usage.columns) {
        if (NOT_COLUMNS.has(column) || has.has(column)) continue;

        // An embed's columns are attributed to the embedded table, so a name
        // that belongs to one of them is not a problem here.
        const belongsToEmbed = [...usage.embeds].some((embed) =>
          result.columns[embed]?.includes(column),
        );
        if (belongsToEmbed) continue;

        problems.push(
          `${usage.table}.${column} — used in ${[...usage.locations].slice(0, 2).join(", ")}`,
        );
      }
    }

    expect(
      problems,
      `These columns are queried but replaying the migrations does not produce ` +
        `them. PostgREST answers 400 and the page renders an empty state, so on ` +
        `a rebuilt environment this is invisible until a learner reports it.`,
    ).toEqual([]);
  });
});

/**
 * The functions the client calls to write its own bookkeeping, exercised for
 * real.
 *
 * These live here rather than in their own file for two reasons. The rebuilt
 * database is already standing from the block above, and `contract/build.mjs`
 * drops and recreates three schemas — two test files resetting the same
 * database in parallel would tear each other's fixtures out from underneath.
 *
 * What they cover is behaviour no other test can reach. The in-memory backend
 * mirrors these RPCs in TypeScript, and a mirror proves the app talks to the
 * shape it expects, never that the SQL agrees. `record_review_day` is a streak
 * rule and a clamp on a client-supplied date; `set_weekly_goal` has to leave
 * completions alone and land on the same week `increment_review_count` uses.
 * Both were written against this harness, and both are the sort of thing that
 * looks right in review and is wrong by one day.
 */
describe.skipIf(!DATABASE_URL)("review bookkeeping functions", () => {
  const LEARNER = "11111111-1111-1111-1111-111111111111";

  /**
   * Run SQL as `LEARNER`.
   *
   * The claims go through PGOPTIONS rather than a leading `SET` statement,
   * which is both how Supabase supplies them and the only way to keep psql's
   * output to the rows we asked for — a `SET` in the same `-c` prints its own
   * command tag, and the first "row" back is then the string "SET".
   */
  function asLearner(sql: string): string[][] {
    return query(sql, {
      PGOPTIONS: `-c request.jwt.claims={"sub":"${LEARNER}","role":"authenticated"}`,
    });
  }

  /** Run SQL through psql, tab-separated and unaligned so it parses. */
  function query(sql: string, env: Record<string, string> = {}): string[][] {
    const out = execFileSync(
      "psql",
      [DATABASE_URL!, "-v", "ON_ERROR_STOP=1", "-At", "-F", "\t", "-c", sql],
      // stderr piped rather than inherited: two of these tests assert that the
      // function raises, and psql's message would otherwise print to the
      // console on a passing run and read like a failure.
      { encoding: "utf8", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
    );
    return out
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t"));
  }

  /** Put a streak on record as if it had ended `daysAgo` days ago. */
  function seedStreak(current: number, longest: number, daysAgo: number) {
    query(
      `UPDATE public.review_streaks SET current_streak = ${current}, ` +
        `longest_streak = ${longest}, ` +
        `last_review_date = (now() AT TIME ZONE 'utc')::date - ${daysAgo} ` +
        `WHERE user_id = '${LEARNER}'`,
    );
  }

  const today = "(now() AT TIME ZONE 'utc')::date";

  beforeAll(() => {
    query(`INSERT INTO auth.users (id) VALUES ('${LEARNER}') ON CONFLICT DO NOTHING`);
  });

  beforeEach(() => {
    query(`DELETE FROM public.review_streaks WHERE user_id = '${LEARNER}'`);
    query(`DELETE FROM public.weekly_goals WHERE user_id = '${LEARNER}'`);
  });

  it("starts a streak at one on the first review", () => {
    const [[current, longest, isToday]] = asLearner(
      `SELECT current_streak, longest_streak, last_review_date = ${today} ` +
        `FROM public.record_review_day(${today});`,
    );
    expect([current, longest, isToday]).toEqual(["1", "1", "t"]);
  });

  it("counts a day, not a review — the second review today changes nothing", () => {
    asLearner(`SELECT public.record_review_day(${today});`);
    const [[current]] = asLearner(
      `SELECT current_streak FROM public.record_review_day(${today});`,
    );
    expect(current).toBe("1");
  });

  it("extends the streak when yesterday is on record", () => {
    asLearner(`SELECT public.record_review_day(${today});`);
    seedStreak(5, 5, 1);
    const [[current, longest]] = asLearner(
      `SELECT current_streak, longest_streak FROM public.record_review_day(${today});`,
    );
    expect([current, longest]).toEqual(["6", "6"]);
  });

  it("restarts after a gap but keeps the longest streak", () => {
    asLearner(`SELECT public.record_review_day(${today});`);
    seedStreak(9, 9, 3);
    const [[current, longest]] = asLearner(
      `SELECT current_streak, longest_streak FROM public.record_review_day(${today});`,
    );
    expect([current, longest]).toEqual(["1", "9"]);
  });

  it("clamps a client-supplied date to one day either side of the server's", () => {
    // Real UTC offsets span -12 to +14, so a day either way covers every
    // genuine local date. Without the clamp a learner could post a run of
    // consecutive dates and mint any streak they liked.
    const [[clamped]] = asLearner(
      `SELECT last_review_date = ${today} + 1 FROM public.record_review_day(${today} + 400);`,
    );
    expect(clamped).toBe("t");
  });

  it("never rewinds the recorded day", () => {
    asLearner(`SELECT public.record_review_day(${today});`);
    const [[unmoved]] = asLearner(
      `SELECT last_review_date = ${today} FROM public.record_review_day(${today} - 1);`,
    );
    expect(unmoved).toBe("t");
  });

  it("refuses an unauthenticated caller", () => {
    expect(() =>
      query(`SELECT public.record_review_day(${today});`),
    ).toThrow(/Not authenticated/);
  });

  it("sets weekly targets without disturbing what is already completed", () => {
    asLearner(`SELECT public.increment_review_count();`);
    const [[reviews, xp, completed]] = asLearner(
      `SELECT target_reviews, target_xp, completed_reviews FROM public.set_weekly_goal(50, 500);`,
    );
    expect([reviews, xp, completed]).toEqual(["50", "500", "1"]);
  });

  it("writes the same week increment_review_count does, not a second row", () => {
    // The bug this replaces: Onboarding and Settings built a SUNDAY week start
    // while the reader and the counter both use Monday, so the targets landed
    // on a row the weekly-goal card never looked at.
    asLearner(`SELECT public.increment_review_count();`);
    asLearner(`SELECT public.set_weekly_goal(50, 500);`);
    const [[rows]] = query(
      `SELECT count(*) FROM public.weekly_goals WHERE user_id = '${LEARNER}'`,
    );
    expect(rows).toBe("1");
  });

  it("rejects a negative target", () => {
    expect(() => asLearner(`SELECT public.set_weekly_goal(-1, 10);`)).toThrow(
      /Targets cannot be negative/,
    );
  });
});

/** Shared helpers for the psql-backed security replay blocks below. */
function runSql(query: string): string {
  return execFileSync(
    "psql",
    [DATABASE_URL!, "-q", "-v", "ON_ERROR_STOP=1", "-At", "-c", query],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

const sqlLines = (out: string) => (out ? out.split("\n") : []);

const setClaims = (claims: Record<string, string>) =>
  `DO $$ BEGIN PERFORM set_config('request.jwt.claims', '${JSON.stringify(claims)}', true); END $$;`;

const asAuthUser = (id: string) => setClaims({ sub: id, role: "authenticated" });

const attemptSql = (what: string, call: string) => `
  DO $$ BEGIN ${call}; INSERT INTO outcomes VALUES ('${what}:ok');
  EXCEPTION WHEN OTHERS THEN INSERT INTO outcomes VALUES ('${what}:' || SQLSTATE); END $$;`;

/**
 * has_role closed to anon and restricted to the caller's own user_id
 * (20261203120000_has_role_closed_and_caller_only.sql, ported from Hikaya
 * 20261012130000 and 20261017130000).
 */
describe.skipIf(!DATABASE_URL)("has_role closed to anon and caller-only", () => {
  it("is executable by signed-in callers and the service role, and by no visitor and not through PUBLIC", () => {
    const out = runSql(`
      SELECT 'grants:' ||
        has_function_privilege('anon', 'public.has_role(uuid, public.app_role)', 'EXECUTE') || ':' ||
        has_function_privilege('authenticated', 'public.has_role(uuid, public.app_role)', 'EXECUTE') || ':' ||
        has_function_privilege('service_role', 'public.has_role(uuid, public.app_role)', 'EXECUTE');
      SELECT 'public:' || count(*) FROM pg_proc p, aclexplode(p.proacl) a
        WHERE p.oid = 'public.has_role(uuid, public.app_role)'::regprocedure AND a.grantee = 0;
    `);
    expect(sqlLines(out)).toEqual(["grants:false:true:true", "public:0"]);
  });

  it("still lets a visitor be asked whether they are an admin: is_admin() runs with its owner's rights", () => {
    const out = runSql(`
      BEGIN;
      SET LOCAL ROLE anon;
      SELECT 'visitor:' || public.is_admin();
      RESET ROLE;
      ROLLBACK;
    `);
    expect(sqlLines(out)).toContain("visitor:false");
  });

  it("has the three bible_lessons write policies for signed-in callers through is_admin()", () => {
    const out = runSql(`
      SELECT 'policy:' || polname || ':' || polcmd::text || ':' ||
             coalesce((SELECT string_agg(rolname, ',') FROM pg_roles WHERE oid = ANY (polroles)), 'public') || ':' ||
             (e ~ 'is_admin') || ':' || (e ~ 'has_role')
        FROM (SELECT *, coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') AS e
                FROM pg_policy
               WHERE polrelid = 'public.bible_lessons'::regclass AND polcmd IN ('a', 'w', 'd')) policies
        ORDER BY polname;
    `);
    expect(sqlLines(out)).toEqual([
      "policy:Admins can delete bible lessons:d:authenticated:true:false",
      "policy:Admins can insert bible lessons:a:authenticated:true:false",
      "policy:Admins can update bible lessons:w:authenticated:true:false",
    ]);
  });

  it("is called by no function that runs with its caller's rights, which the policy dependency check cannot see", () => {
    const out = runSql(`
      SELECT 'invoker:' || p.oid::regprocedure
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND p.prokind = 'f'
         AND NOT p.prosecdef AND pg_get_functiondef(p.oid) ~* '\\mhas_role"?\\s*\\('
       ORDER BY 1;
      SELECT 'other owner:' || p.oid::regprocedure
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND p.prokind = 'f'
         AND p.prosecdef AND pg_get_functiondef(p.oid) ~* '\\mhas_role"?\\s*\\('
         AND p.proowner <> (SELECT proowner FROM pg_proc WHERE oid = 'public.has_role(uuid, public.app_role)'::regprocedure)
       ORDER BY 1;
    `);
    expect(sqlLines(out).filter(Boolean)).toEqual([]);

    const seen = runSql(`
      SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
         AND pg_get_functiondef(p.oid) ~* '\\mhas_role"?\\s*\\(' AND p.proname = 'is_admin';
    `);
    expect(seen).toBe("1");
  });

  it("lets an admin write a lesson and refuses a learner and a visitor, the visitor with an ordinary refusal", () => {
    const admin = "00000000-0000-4000-8000-0000000000b1";
    const learner = "00000000-0000-4000-8000-0000000000b2";
    const attempt = (who: string, call: string) => `
      DO $$ BEGIN ${call}; INSERT INTO outcomes VALUES ('${who}:ok');
      EXCEPTION WHEN OTHERS THEN INSERT INTO outcomes VALUES ('${who}:' || SQLSTATE || ':' || left(SQLERRM, 40)); END $$;`;
    const insert = (title: string) =>
      `INSERT INTO public.bible_lessons (title, book_usfm, book_name, chapter, created_by)
         VALUES ('${title}', 'GEN', 'Genesis', 1, '${admin}')`;
    const out = runSql(`
      BEGIN;
      INSERT INTO auth.users (id) VALUES ('${admin}'), ('${learner}') ON CONFLICT DO NOTHING;
      INSERT INTO public.user_roles (user_id, role) VALUES ('${admin}', 'admin');
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.bible_lessons TO anon, authenticated;
      CREATE TEMP TABLE outcomes (what text);
      GRANT ALL ON outcomes TO anon, authenticated;
      INSERT INTO public.bible_lessons (id, title, book_usfm, book_name, chapter, created_by)
        VALUES ('00000000-0000-4000-8000-0000000000b3', 'seed', 'GEN', 'Genesis', 1, '${admin}');

      SET LOCAL ROLE authenticated;
      ${asAuthUser(admin)}
      ${attempt("admin-insert", insert("by admin"))}
      ${attempt("admin-update", "UPDATE public.bible_lessons SET title = 'edited' WHERE id = '00000000-0000-4000-8000-0000000000b3'; IF NOT FOUND THEN RAISE EXCEPTION 'nothing updated'; END IF")}
      ${attempt("admin-delete", "DELETE FROM public.bible_lessons WHERE id = '00000000-0000-4000-8000-0000000000b3'; IF NOT FOUND THEN RAISE EXCEPTION 'nothing deleted'; END IF")}
      ${asAuthUser(learner)}
      ${attempt("learner-insert", insert("by learner"))}
      RESET ROLE;
      SET LOCAL ROLE anon;
      RESET request.jwt.claims;
      ${attempt("visitor-insert", insert("by visitor"))}
      RESET ROLE;
      SELECT 'outcome:' || what FROM outcomes;
      ROLLBACK;
    `);
    const outcomes = sqlLines(out).filter((line) => line.startsWith("outcome:"));
    expect(outcomes).toEqual([
      "outcome:admin-insert:ok",
      "outcome:admin-update:ok",
      "outcome:admin-delete:ok",
      expect.stringMatching(/^outcome:learner-insert:42501:new row violates row-level secur/),
      expect.stringMatching(/^outcome:visitor-insert:42501:new row violates row-level secur/),
    ]);
  });

  const admin = "00000000-0000-4000-8000-0000000000c1";
  const otherAdmin = "00000000-0000-4000-8000-0000000000c2";
  const learner = "00000000-0000-4000-8000-0000000000c3";
  const seedRoles = `
    INSERT INTO auth.users (id) VALUES ('${admin}'), ('${otherAdmin}'), ('${learner}') ON CONFLICT DO NOTHING;
    INSERT INTO public.user_roles (user_id, role)
      VALUES ('${admin}', 'admin'), ('${otherAdmin}', 'admin'), ('${learner}', 'complimentary');`;

  it("tells a signed-in caller about themselves and tells them nothing about anyone else", () => {
    const out = runSql(`
      BEGIN;
      ${seedRoles}
      SET LOCAL ROLE authenticated;
      ${asAuthUser(admin)}
      SELECT 'admin-self:' || public.has_role('${admin}', 'admin');
      SELECT 'admin-asks-other:' || public.has_role('${otherAdmin}', 'admin');
      ${asAuthUser(learner)}
      SELECT 'learner-self-held:' || public.has_role('${learner}', 'complimentary');
      SELECT 'learner-self-not:' || public.has_role('${learner}', 'admin');
      SELECT 'learner-asks-admin:' || public.has_role('${admin}', 'admin');
      SELECT 'learner-asks-null:' || coalesce(public.has_role(NULL, 'admin')::text, 'null');
      RESET ROLE;
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => /^(admin|learner)-/.test(line))).toEqual([
      "admin-self:true",
      "admin-asks-other:false",
      "learner-self-held:true",
      "learner-self-not:false",
      "learner-asks-admin:false",
      "learner-asks-null:false",
    ]);
  });

  it("still answers about anyone when nobody is signed in: the service role and a session on the database", () => {
    const out = runSql(`
      BEGIN;
      ${seedRoles}
      SET LOCAL ROLE service_role;
      ${setClaims({ role: "service_role" })}
      SELECT 'service:' || public.has_role('${admin}', 'admin') || ':' || public.has_role('${learner}', 'admin');
      RESET ROLE;
      RESET request.jwt.claims;
      SELECT 'database:' || public.has_role('${admin}', 'admin') || ':' || public.has_role('${learner}', 'admin');
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual(expect.arrayContaining(["service:true:false", "database:true:false"]));
  });

  it("still tells the wrappers built on it what they ask for the caller", () => {
    const out = runSql(`
      BEGIN;
      ${seedRoles}
      SET LOCAL ROLE authenticated;
      ${asAuthUser(admin)}
      SELECT 'wrapper-admin:' || public.is_admin() || ':' || public.has_bible_access();
      ${asAuthUser(learner)}
      SELECT 'wrapper-learner:' || public.is_admin() || ':' || public.has_bible_access();
      RESET ROLE;
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual(expect.arrayContaining(["wrapper-admin:true:true", "wrapper-learner:false:false"]));
  });

  it("is asked with an id other than auth.uid() by nothing but the server-only user_has_bible_access", () => {
    const out = runSql(`
      WITH hr AS (SELECT 'public.has_role(uuid, public.app_role)'::regprocedure AS oid),
      pat AS (SELECT '\\m(has_role|user_has_bible_access)"?\\s*\\(\\s*(?!\\(?\\s*(select\\s+)?auth\\.uid\\(\\))'::text AS re)
      SELECT 'caller:' || what FROM (
        SELECT 'function ' || p.pronamespace::regnamespace::text || '.' || p.proname AS what
          FROM pg_proc p, pat, hr
         WHERE p.pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
           AND p.prokind = 'f' AND p.oid <> hr.oid AND pg_get_functiondef(p.oid) ~* pat.re
        UNION ALL
        SELECT 'policy ' || polname || ' on ' || polrelid::regclass::text
          FROM pg_policy, pat
         WHERE coalesce(pg_get_expr(polqual, polrelid), '') || ' ' || coalesce(pg_get_expr(polwithcheck, polrelid), '') ~* pat.re
        UNION ALL
        SELECT 'view ' || schemaname || '.' || viewname FROM pg_views, pat
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND definition ~* pat.re
        UNION ALL
        SELECT 'materialized view ' || schemaname || '.' || matviewname FROM pg_matviews, pat
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND definition ~* pat.re
        UNION ALL
        SELECT 'rule ' || schemaname || '.' || tablename || '.' || rulename FROM pg_rules, pat
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND definition ~* pat.re
        UNION ALL
        SELECT 'trigger ' || tgname || ' on ' || tgrelid::regclass::text FROM pg_trigger, pat
         WHERE NOT tgisinternal AND pg_get_triggerdef(oid) ~* pat.re
        UNION ALL
        SELECT 'index ' || schemaname || '.' || indexname FROM pg_indexes, pat
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND indexdef ~* pat.re
        UNION ALL
        SELECT 'default ' || adrelid::regclass::text FROM pg_attrdef, pat WHERE pg_get_expr(adbin, adrelid) ~* pat.re
        UNION ALL
        SELECT 'constraint ' || conname FROM pg_constraint, pat WHERE pg_get_constraintdef(oid) ~* pat.re
      ) found ORDER BY 1;
    `);
    expect(sqlLines(out).filter(Boolean)).toEqual(["caller:function public.user_has_bible_access"]);
  });

  it("does not flag the (select auth.uid()) idiom, or a caller of user_has_bible_access that passes another id", () => {
    const out = runSql(`
      BEGIN;
      CREATE FUNCTION public.zz_wrapped() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
        $f$ SELECT public.has_role((SELECT auth.uid()), 'admin') $f$;
      CREATE FUNCTION public.zz_other(o uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
        $f$ SELECT public.user_has_bible_access(o) $f$;
      WITH pat AS (SELECT '\\m(has_role|user_has_bible_access)"?\\s*\\(\\s*(?!\\(?\\s*(select\\s+)?auth\\.uid\\(\\))'::text AS re)
      SELECT 'flagged:' || p.proname FROM pg_proc p, pat
       WHERE p.proname IN ('zz_wrapped', 'zz_other') AND pg_get_functiondef(p.oid) ~* pat.re
       ORDER BY 1;
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => line.startsWith("flagged:"))).toEqual(["flagged:zz_other"]);
  });
});

/**
 * Security audit 2026-11 database hardening
 * (20261203120100_security_audit_hardening.sql, ported from Hikaya
 * 20261107120000_security_audit_hardening.sql).
 */
describe.skipIf(!DATABASE_URL)("security audit hardening", () => {
  it("D1: leaderboard_profiles is read-only to visitors and learners, uses security_invoker=false with security_barrier=true, and masks hidden institutions", () => {
    const open = "00000000-0000-4000-8000-0000000000f1";
    const hidden = "00000000-0000-4000-8000-0000000000f2";
    const out = runSql(`
      BEGIN;
      SET LOCAL session_replication_role = replica;
      INSERT INTO public.profiles (user_id, display_name, show_on_leaderboard, show_institution, custom_institution)
        VALUES ('${open}', 'Open', true, true, 'Open School'),
               ('${hidden}', 'Hidden', true, false, 'Private School');
      SET LOCAL session_replication_role = origin;
      CREATE TEMP TABLE outcomes (what text);
      GRANT ALL ON outcomes TO anon, authenticated;

      SET LOCAL ROLE anon;
      ${attemptSql("anon-update", `UPDATE public.leaderboard_profiles SET display_name = 'pwned'`)}
      ${attemptSql("anon-delete", `DELETE FROM public.leaderboard_profiles`)}
      ${attemptSql("anon-insert", `INSERT INTO public.leaderboard_profiles (user_id, display_name) VALUES (gen_random_uuid(), 'x')`)}
      ${attemptSql("anon-read", `PERFORM 1 FROM public.leaderboard_profiles`)}
      RESET ROLE;
      SET LOCAL ROLE authenticated;
      ${asAuthUser(open)}
      ${attemptSql("auth-update", `UPDATE public.leaderboard_profiles SET display_name = 'pwned'`)}
      ${attemptSql("auth-delete", `DELETE FROM public.leaderboard_profiles`)}
      ${attemptSql("auth-read", `PERFORM 1 FROM public.leaderboard_profiles`)}
      SELECT 'seen:' || display_name || ':' || coalesce(custom_institution, '-') || ':' || show_institution
        FROM public.leaderboard_profiles WHERE user_id IN ('${open}', '${hidden}') ORDER BY display_name;
      RESET ROLE;
      SELECT 'profiles:' || string_agg(display_name, ',' ORDER BY display_name) FROM public.profiles WHERE user_id IN ('${open}', '${hidden}');
      SELECT 'opts:' || array_to_string(reloptions, ',') FROM pg_class WHERE oid = 'public.leaderboard_profiles'::regclass;
      SELECT 'outcome:' || what FROM outcomes;
      ROLLBACK;
    `);
    const rows = sqlLines(out);
    expect(rows.filter((line) => /^(outcome|seen|profiles):/.test(line))).toEqual([
      "seen:Hidden:-:false",
      "seen:Open:Open School:true",
      "profiles:Hidden,Open",
      "outcome:anon-update:42501",
      "outcome:anon-delete:42501",
      "outcome:anon-insert:42501",
      "outcome:anon-read:ok",
      "outcome:auth-update:42501",
      "outcome:auth-delete:42501",
      "outcome:auth-read:ok",
    ]);
    const optsLine = rows.find((line) => line.startsWith("opts:")) ?? "";
    expect(optsLine).toContain("security_invoker=false");
    expect(optsLine).toContain("security_barrier=true");
  });

  it("D2: only the system buckets are listable by everyone; the user buckets list to their owner's folder alone", () => {
    const me = "00000000-0000-4000-8000-0000000000f3";
    const you = "00000000-0000-4000-8000-0000000000f4";
    const out = runSql(`
      BEGIN;
      GRANT SELECT ON storage.objects TO anon, authenticated;
      INSERT INTO storage.objects (bucket_id, name) VALUES
        ('audio', 'a.mp3'), ('flashcard-images', 'a.png'), ('flashcard-audio', 'a.mp3'),
        ('tutor-audio-clips', '${me}/mine.wav'), ('tutor-audio-clips', '${you}/yours.wav'),
        ('avatars', '${me}/me.png'), ('avatars', '${you}/you.png'),
        ('meme-uploads', '${you}/meme.png');
      SET LOCAL ROLE anon;
      SELECT 'anon:' || coalesce(string_agg(bucket_id, ',' ORDER BY bucket_id), '') FROM storage.objects;
      RESET ROLE;
      SET LOCAL ROLE authenticated;
      ${asAuthUser(me)}
      SELECT 'me:' || coalesce(string_agg(bucket_id || '/' || name, ',' ORDER BY bucket_id, name), '') FROM storage.objects;
      RESET ROLE;
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => /^(anon|me):/.test(line))).toEqual([
      "anon:audio,flashcard-audio,flashcard-images",
      `me:audio/a.mp3,avatars/${me}/me.png,flashcard-audio/a.mp3,flashcard-images/a.png,tutor-audio-clips/${me}/mine.wav`,
    ]);
  });

  it("D3/B1: grants no signed-in or anonymous caller a write to any column of an episode, while keeping read and delete", () => {
    const creator = "00000000-0000-4000-8000-0000000000d1";
    const admin = "00000000-0000-4000-8000-0000000000d2";
    const episode = "00000000-0000-4000-8000-0000000000d3";
    const refusedMake = "00000000-0000-4000-8000-0000000000d5";
    const out = runSql(`
      BEGIN;
      SELECT 'play_count:' ||
        has_column_privilege('authenticated', 'public.listen_episodes', 'play_count', 'UPDATE') || ':' ||
        has_column_privilege('authenticated', 'public.listen_episodes', 'play_count', 'INSERT') || ':' ||
        has_column_privilege('anon', 'public.listen_episodes', 'play_count', 'UPDATE') || ':' ||
        has_column_privilege('anon', 'public.listen_episodes', 'play_count', 'INSERT') || ':' ||
        has_column_privilege('service_role', 'public.listen_episodes', 'play_count', 'UPDATE') || ':' ||
        has_column_privilege('service_role', 'public.listen_episodes', 'play_count', 'INSERT');
      SELECT 'writable:' || count(*) FROM pg_attribute
       WHERE attrelid = 'public.listen_episodes'::regclass AND attnum > 0 AND NOT attisdropped
         AND (has_column_privilege('authenticated', attrelid, attnum, 'UPDATE')
              OR has_column_privilege('authenticated', attrelid, attnum, 'INSERT')
              OR has_column_privilege('anon', attrelid, attnum, 'UPDATE')
              OR has_column_privilege('anon', attrelid, attnum, 'INSERT'));
      SELECT 'policies:' || count(*) FROM pg_policy
       WHERE polrelid = 'public.listen_episodes'::regclass AND polcmd IN ('a', 'w');
      SELECT 'table:' ||
        has_table_privilege('authenticated', 'public.listen_episodes', 'SELECT') || ':' ||
        has_table_privilege('authenticated', 'public.listen_episodes', 'DELETE') || ':' ||
        has_column_privilege('authenticated', 'public.listen_episodes', 'play_count', 'SELECT');

      INSERT INTO auth.users (id) VALUES ('${creator}'), ('${admin}') ON CONFLICT DO NOTHING;
      INSERT INTO public.user_roles (user_id, role) VALUES ('${admin}', 'admin');
      INSERT INTO public.listen_episodes (id, creator_id, dialect, format, topic, length_bucket, title)
        VALUES ('${episode}', '${creator}', 'Gulf', 'story', 'souq', 'short', 'The souq');
      CREATE TEMP TABLE outcomes (what text);
      GRANT ALL ON outcomes TO authenticated;

      SET LOCAL ROLE authenticated;
      ${asAuthUser(creator)}
      ${attemptSql("creator-patch-count", `UPDATE public.listen_episodes SET play_count = 999999 WHERE id = '${episode}'`)}
      ${attemptSql("creator-rename", `UPDATE public.listen_episodes SET title = 'Renamed' WHERE id = '${episode}'`)}
      ${attemptSql("creator-script", `UPDATE public.listen_episodes SET script = '[]'::jsonb WHERE id = '${episode}'`)}
      ${attemptSql("creator-make", `INSERT INTO public.listen_episodes (id, creator_id, dialect, format, topic, length_bucket, title)
          VALUES ('${refusedMake}', '${creator}', 'Gulf', 'story', 'souq', 'short', 'Mine')`)}
      ${asAuthUser(admin)}
      ${attemptSql("admin-rename", `UPDATE public.listen_episodes SET title = 'Moderated' WHERE id = '${episode}'`)}
      ${asAuthUser(creator)}
      ${attemptSql("creator-read", `PERFORM 1 FROM public.listen_episodes WHERE id = '${episode}'; IF NOT FOUND THEN RAISE EXCEPTION 'unreadable'; END IF`)}
      ${attemptSql("creator-delete", `DELETE FROM public.listen_episodes WHERE id = '${episode}'; IF NOT FOUND THEN RAISE EXCEPTION 'nothing deleted'; END IF`)}
      RESET ROLE;
      SELECT 'outcome:' || what FROM outcomes;
      SELECT 'refused:' || count(*) FROM public.listen_episodes WHERE id = '${refusedMake}';
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual([
      "play_count:false:false:false:false:true:true",
      "writable:0",
      "policies:0",
      "table:true:true:true",
      "outcome:creator-patch-count:42501",
      "outcome:creator-rename:42501",
      "outcome:creator-script:42501",
      "outcome:creator-make:42501",
      "outcome:admin-rename:42501",
      "outcome:creator-read:ok",
      "outcome:creator-delete:ok",
      "refused:0",
    ]);
  });

  it("D4: a learner cannot write their own streak, and can still read it", () => {
    const user = "00000000-0000-4000-8000-0000000000f5";
    const out = runSql(`
      BEGIN;
      INSERT INTO auth.users (id) VALUES ('${user}') ON CONFLICT DO NOTHING;
      INSERT INTO public.review_streaks (user_id, current_streak, longest_streak) VALUES ('${user}', 2, 3);
      CREATE TEMP TABLE outcomes (what text);
      GRANT ALL ON outcomes TO authenticated;
      SET LOCAL ROLE authenticated;
      ${asAuthUser(user)}
      ${attemptSql("update", `UPDATE public.review_streaks SET current_streak = 999, longest_streak = 999 WHERE user_id = '${user}'`)}
      ${attemptSql("insert", `INSERT INTO public.review_streaks (user_id, current_streak) VALUES (gen_random_uuid(), 5)`)}
      ${attemptSql("read", `PERFORM 1 FROM public.review_streaks WHERE user_id = '${user}'; IF NOT FOUND THEN RAISE EXCEPTION 'unreadable'; END IF`)}
      RESET ROLE;
      SELECT 'outcome:' || what FROM outcomes;
      SELECT 'streak:' || current_streak || ':' || longest_streak FROM public.review_streaks WHERE user_id = '${user}';
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => /^(outcome|streak):/.test(line))).toEqual([
      "outcome:update:42501",
      "outcome:insert:42501",
      "outcome:read:ok",
      "streak:2:3",
    ]);
  });

  it("D4: a battle's opponent cannot touch the challenger's result, cannot complete before challenger plays, and the winner is worked out by the database", () => {
    const challenger = "00000000-0000-4000-8000-0000000000f6";
    const opponent = "00000000-0000-4000-8000-0000000000f7";
    const stranger = "00000000-0000-4000-8000-0000000000f8";
    const battle = (n: number) => `00000000-0000-4000-8000-00000000010${n}`;
    const complete = (id: string, score: number, time: number, claimed: string) =>
      `UPDATE public.vocab_battles SET opponent_score = ${score}, opponent_time_ms = ${time},
         opponent_played_at = now(), status = 'completed', winner_id = '${claimed}', completed_at = now()
       WHERE id = '${id}'`;
    const out = runSql(`
      BEGIN;
      INSERT INTO auth.users (id) VALUES ('${challenger}'), ('${opponent}'), ('${stranger}') ON CONFLICT DO NOTHING;
      GRANT SELECT, INSERT, UPDATE ON public.vocab_battles TO authenticated;
      INSERT INTO public.vocab_battles (id, challenger_id, opponent_id, challenger_score, challenger_time_ms, challenger_played_at) VALUES
        ('${battle(1)}', '${challenger}', '${opponent}', 5, 30000, now()),
        ('${battle(2)}', '${challenger}', '${opponent}', 5, 30000, now()),
        ('${battle(3)}', '${challenger}', '${opponent}', 5, 30000, now()),
        ('${battle(4)}', '${challenger}', '${opponent}', 5, 30000, now()),
        ('${battle(5)}', '${challenger}', '${opponent}', NULL, NULL, NULL),
        ('${battle(6)}', '${challenger}', '${opponent}', 5, 30000, now()),
        ('${battle(7)}', '${challenger}', '${opponent}', NULL, NULL, NULL);
      CREATE TEMP TABLE outcomes (what text);
      GRANT ALL ON outcomes TO authenticated;
      SET LOCAL ROLE authenticated;

      ${asAuthUser(opponent)}
      ${attemptSql("opp-rewrites-challenger", `UPDATE public.vocab_battles SET challenger_score = 0 WHERE id = '${battle(1)}'`)}
      ${attemptSql("opp-swaps-players", `UPDATE public.vocab_battles SET challenger_id = '${opponent}', opponent_id = '${challenger}' WHERE id = '${battle(1)}'`)}
      ${attemptSql("opp-lower-claims-win", complete(battle(1), 3, 10000, opponent))}
      ${attemptSql("opp-higher", complete(battle(2), 8, 90000, challenger))}
      ${attemptSql("opp-tie-faster", complete(battle(3), 5, 20000, challenger))}
      ${attemptSql("opp-tie-slower", complete(battle(4), 5, 40000, opponent))}
      ${attemptSql("opp-vs-unplayed", complete(battle(5), 1, 40000, challenger))}
      ${attemptSql("opp-edits-after", `UPDATE public.vocab_battles SET opponent_score = 99, winner_id = '${opponent}' WHERE id = '${battle(1)}'`)}

      ${asAuthUser(challenger)}
      ${attemptSql("chal-sets-winner", `UPDATE public.vocab_battles SET winner_id = '${challenger}', status = 'completed' WHERE id = '${battle(6)}'`)}
      ${attemptSql("chal-rewrites-opponent", `UPDATE public.vocab_battles SET opponent_score = 0 WHERE id = '${battle(4)}'`)}
      ${attemptSql("chal-omits-played-at", `UPDATE public.vocab_battles SET challenger_score = 4, challenger_time_ms = 25000 WHERE id = '${battle(7)}'`)}
      ${attemptSql("chal-rewrites-score", `UPDATE public.vocab_battles SET challenger_score = 10 WHERE id = '${battle(7)}'`)}
      RESET ROLE;
      SELECT 'outcome:' || what FROM outcomes;
      SELECT 'result:' || right(id::text, 1) || ':' || status || ':' || coalesce(opponent_score::text, '-') || ':' ||
             CASE winner_id WHEN '${challenger}' THEN 'challenger' WHEN '${opponent}' THEN 'opponent' ELSE 'none' END
        FROM public.vocab_battles ORDER BY id;
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => /^(outcome|result):/.test(line))).toEqual([
      "outcome:opp-rewrites-challenger:42501",
      "outcome:opp-swaps-players:42501",
      "outcome:opp-lower-claims-win:ok",
      "outcome:opp-higher:ok",
      "outcome:opp-tie-faster:ok",
      "outcome:opp-tie-slower:ok",
      "outcome:opp-vs-unplayed:42501",
      "outcome:opp-edits-after:42501",
      "outcome:chal-sets-winner:42501",
      "outcome:chal-rewrites-opponent:42501",
      "outcome:chal-omits-played-at:ok",
      "outcome:chal-rewrites-score:42501",
      "result:1:completed:3:challenger",
      "result:2:completed:8:opponent",
      "result:3:completed:5:opponent",
      "result:4:completed:5:challenger",
      "result:5:pending:-:none",
      "result:6:pending:-:none",
      "result:7:pending:-:none",
    ]);
  });

  it("D4: the battle guard is a trigger function nobody can call", () => {
    const out = runSql(`
      SELECT 'exec:' ||
        has_function_privilege('anon', 'public.guard_vocab_battle_update()', 'EXECUTE') || ':' ||
        has_function_privilege('authenticated', 'public.guard_vocab_battle_update()', 'EXECUTE');
    `);
    expect(out).toBe("exec:false:false");
  });

  it("B5, F1, F2: push endpoints, embed URLs and feedback routes are held to what the app writes", () => {
    const user = "00000000-0000-4000-8000-0000000000f9";
    const push = (endpoint: string) =>
      `INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('${user}', '${endpoint}', 'k', 'a')`;
    const video = (url: string) =>
      `INSERT INTO public.discover_videos (title, source_url, embed_url, created_by) VALUES ('t', 'https://x.test', '${url}', '${user}')`;
    const route = (value: string) =>
      `INSERT INTO public.beta_feedback (user_id, type, message, route) VALUES ('${user}', 'bug', 'm', ${value})`;
    const cases: Array<[string, string, boolean]> = [
      ["push-fcm", push("https://fcm.googleapis.com/fcm/send/abc"), true],
      ["push-mozilla", push("https://updates.push.services.mozilla.com/wpush/v2/abc"), true],
      ["push-wns", push("https://db5p.notify.windows.com/w/?token=abc"), true],
      ["push-apple", push("https://web.push.apple.com/abc"), true],
      ["push-internal", push("https://169.254.169.254/latest/meta-data/"), false],
      ["push-http", push("http://fcm.googleapis.com/fcm/send/abc"), false],
      ["push-lookalike", push("https://fcm.googleapis.com.evil.test/x"), false],
      ["push-userinfo", push("https://fcm.googleapis.com@evil.test/x"), false],
      ["video-nocookie", video("https://www.youtube-nocookie.com/embed/abc?enablejsapi=1&rel=0"), true],
      ["video-youtube-watch", video("https://www.youtube.com/watch?v=abc"), true],
      ["video-youtu-be", video("https://youtu.be/abc"), true],
      ["video-tiktok-player", video("https://www.tiktok.com/player/v1/7300000000000000000"), true],
      ["video-tiktok-short", video("https://vm.tiktok.com/ZM123/"), true],
      ["video-instagram", video("https://www.instagram.com/p/abc/embed"), true],
      ["video-javascript", video("javascript:alert(1)"), false],
      ["video-data", video("data:text/html,<script>1</script>"), false],
      ["video-http", video("http://www.youtube.com/embed/abc"), false],
      ["video-lookalike", video("https://youtube.com.evil.test/embed/abc"), false],
      ["video-userinfo", video("https://youtube.com@evil.test/embed/abc"), false],
      ["video-userinfo-port", video("https://www.youtube.com:pw@evil.test/embed/x"), false],
      ["route-root", route("'/'"), true],
      ["route-path", route("'/review'"), true],
      ["route-null", route("NULL"), true],
      ["route-javascript", route("'javascript:alert(1)'"), false],
      ["route-protocol-relative", route("'//evil.test'"), false],
      ["route-backslash", route(String.raw`E'/\\evil.test'`), false],
      ["route-tab", route(String.raw`E'/\t/evil.test'`), false],
      ["route-absolute", route("'https://evil.test'"), false],
    ];
    const out = runSql(`
      BEGIN;
      SET LOCAL session_replication_role = replica;
      CREATE TEMP TABLE outcomes (what text);
      ${cases.map(([what, call]) => attemptSql(what, call)).join("\n")}
      SELECT 'outcome:' || what FROM outcomes;
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => line.startsWith("outcome:"))).toEqual(
      cases.map(([what, , admitted]) => `outcome:${what}:${admitted ? "ok" : "23514"}`),
    );
  });
});

/** 20261224100300: the board read other learners' XP through a policy that could not see their profile. */
describe.skipIf(!DATABASE_URL)("public progress visibility", () => {
  it("shows a learner the XP and streak of those who opted in, and of nobody else", () => {
    const reader = "00000000-0000-4000-8000-0000000000e1";
    const open = "00000000-0000-4000-8000-0000000000e2";
    const hidden = "00000000-0000-4000-8000-0000000000e3";
    const out = runSql(`
      BEGIN;
      SET LOCAL session_replication_role = replica;
      INSERT INTO public.profiles (user_id, display_name, show_on_leaderboard)
        VALUES ('${reader}', 'Reader', false), ('${open}', 'Open', true), ('${hidden}', 'Hidden', false);
      INSERT INTO public.user_xp (user_id, total_xp) VALUES ('${reader}', 1), ('${open}', 2), ('${hidden}', 3);
      INSERT INTO public.review_streaks (user_id, current_streak) VALUES ('${reader}', 1), ('${open}', 2), ('${hidden}', 3);
      SET LOCAL session_replication_role = origin;
      GRANT SELECT ON public.user_xp, public.review_streaks TO anon, authenticated;

      SET LOCAL ROLE authenticated;
      ${asAuthUser(reader)}
      SELECT 'learner-xp:' || string_agg(total_xp::text, ',' ORDER BY total_xp) FROM public.user_xp WHERE user_id IN ('${reader}', '${open}', '${hidden}');
      SELECT 'learner-streaks:' || string_agg(current_streak::text, ',' ORDER BY current_streak) FROM public.review_streaks WHERE user_id IN ('${reader}', '${open}', '${hidden}');
      RESET ROLE;
      SET LOCAL ROLE anon;
      ${setClaims({ role: "anon" })}
      SELECT 'visitor-xp:' || string_agg(total_xp::text, ',' ORDER BY total_xp) FROM public.user_xp WHERE user_id IN ('${reader}', '${open}', '${hidden}');
      SELECT 'visitor-streaks:' || count(*) FROM public.review_streaks WHERE user_id IN ('${reader}', '${open}', '${hidden}');
      RESET ROLE;
      ROLLBACK;
    `);
    expect(sqlLines(out).filter((line) => /^(learner|visitor)-/.test(line))).toEqual([
      "learner-xp:1,2",
      "learner-streaks:1,2",
      "visitor-xp:2",
      "visitor-streaks:0",
    ]);
  });
});

describe.skipIf(!DATABASE_URL)("review_log, FSRS weights and review_style", () => {
  it("logs word_reviews, user_set_phrases and saved decks via triggers, handles undo, and enforces RLS/CHECKs", () => {
    const me = "00000000-0000-4000-8000-0000000000e1";
    const other = "00000000-0000-4000-8000-0000000000e2";
    const wId = "00000000-0000-4000-8000-0000000000e3";
    const spId = "00000000-0000-4000-8000-0000000000e4";
    const uvId = "00000000-0000-4000-8000-0000000000e5";
    const upId = "00000000-0000-4000-8000-0000000000e6";
    const out = runSql(`
      BEGIN;
      INSERT INTO auth.users (id) VALUES ('${me}'), ('${other}') ON CONFLICT DO NOTHING;
      INSERT INTO public.profiles (user_id, review_style, fsrs_weights, fsrs_weights_reviews)
        VALUES ('${me}', 'quiz', '[1,2,3]'::jsonb, 1200)
        ON CONFLICT (user_id) DO UPDATE
        SET review_style = EXCLUDED.review_style,
            fsrs_weights = EXCLUDED.fsrs_weights,
            fsrs_weights_reviews = EXCLUDED.fsrs_weights_reviews;
      INSERT INTO public.vocabulary_words (id, word_arabic, word_english) VALUES ('${wId}', 'كتاب', 'book');
      INSERT INTO public.set_phrases (id, phrase_arabic, phrase_english) VALUES ('${spId}', 'أهلاً', 'hello');
      INSERT INTO public.user_vocabulary (id, user_id, word_arabic, word_english) VALUES ('${uvId}', '${me}', 'قلم', 'pen');
      INSERT INTO public.user_phrases (id, user_id, phrase_arabic, phrase_english) VALUES ('${upId}', '${me}', 'شكراً', 'thank you');

      CREATE TEMP TABLE outcomes (what text);
      GRANT ALL ON outcomes TO authenticated;
      GRANT SELECT, INSERT, UPDATE ON public.profiles, public.word_reviews, public.user_set_phrases, public.user_vocabulary, public.user_phrases TO authenticated;

      SET LOCAL ROLE authenticated;
      ${asAuthUser(me)}
      ${attemptSql("direct-insert-refused", `INSERT INTO public.review_log (user_id, deck, card_id, item_id, direction, reviewed_at) VALUES ('${me}', 'word', gen_random_uuid(), gen_random_uuid(), 'recognition', now())`)}
      ${attemptSql("bad-style-refused", `UPDATE public.profiles SET review_style = 'games' WHERE user_id = '${me}'`)}

      INSERT INTO public.word_reviews (user_id, word_id, ease_factor, difficulty, interval_days, repetitions, last_result, last_reviewed_at, last_quiz_format, last_quiz_step, last_quiz_at)
        VALUES ('${me}', '${wId}', 3.2, 5.0, 3, 1, 'good', '2026-10-01T10:00:00Z', 'cloze-hint', 1, '2026-10-01T10:00:00Z');
      INSERT INTO public.user_set_phrases (user_id, phrase_id, ease_factor, difficulty, interval_days, repetitions, last_quality, last_reviewed_at)
        VALUES ('${me}', '${spId}', 3.0, 5.0, 3, 1, 5, '2026-10-01T10:01:00Z');
      UPDATE public.user_vocabulary
        SET ease_factor = 3.2, difficulty = 5.0, interval_days = 3, repetitions = 1,
            last_reviewed_at = '2026-10-01T10:02:00Z', last_result = 'good', last_result_at = '2026-10-01T10:02:00Z'
        WHERE id = '${uvId}';
      UPDATE public.user_vocabulary
        SET ease_factor = 2.5, difficulty = 5.0, interval_days = 0, repetitions = 0,
            last_reviewed_at = NULL, last_result = NULL, last_result_at = NULL
        WHERE id = '${uvId}';
      UPDATE public.user_phrases
        SET ease_factor = 3.2, difficulty = 5.0, interval_days = 3, repetitions = 1,
            last_reviewed_at = '2026-10-01T10:03:00Z', last_result = 'easy', last_result_at = '2026-10-01T10:03:00Z'
        WHERE id = '${upId}';
      RESET ROLE;

      SELECT 'logged:' || deck || ':' || direction || ':' || coalesce(rating, '-') || ':' || coalesce(quiz_format, '-') || ':' || coalesce(quiz_step::text, '-')
        FROM public.review_log WHERE user_id = '${me}' ORDER BY reviewed_at;
      SELECT 'outcome:' || what FROM outcomes;
      ROLLBACK;
    `);
    const lines = sqlLines(out);
    expect(lines.filter((line) => line.startsWith("logged:"))).toEqual([
      "logged:word:recognition:good:cloze-hint:1",
      "logged:set_phrase:recognition:easy:-:-",
      "logged:saved_phrase:recognition:easy:-:-",
    ]);
    expect(lines.filter((line) => line.startsWith("outcome:"))).toEqual([
      "outcome:direct-insert-refused:42501",
      "outcome:bad-style-refused:23514",
    ]);
  });
});

describe.skipIf(DATABASE_URL)("migration replay (skipped)", () => {
  it("explains why it did not run", () => {
    // A silent skip reads as a pass. This makes the reason visible in the
    // output of a normal `npm test`.
    expect(DATABASE_URL).toBeUndefined();
  });
});

/** Points races count points, and only the server moves them (20261225100100_xp_races.sql). */
describe.skipIf(!DATABASE_URL)("points races between friends", () => {
  const SARA = "00000000-0000-4000-8000-00000000c001";
  const OMAR = "00000000-0000-4000-8000-00000000c002";
  const RACE = "00000000-0000-4000-8000-00000000c0aa";
  const row = `SELECT 'race:' || status || ':' || challenger_progress || ':' || challenged_progress || ':' ||
    COALESCE(CASE winner_id WHEN '${SARA}' THEN 'sara' WHEN '${OMAR}' THEN 'omar' END, 'none')
    FROM public.challenges WHERE id = '${RACE}';`;
  /** Sara challenges Omar to 100 points, trying to start with the race already won. */
  const start = `
    BEGIN;
    CREATE TEMP TABLE outcomes (line text) ON COMMIT DROP;
    GRANT ALL ON outcomes TO authenticated;
    INSERT INTO auth.users (id) VALUES ('${SARA}'), ('${OMAR}') ON CONFLICT DO NOTHING;
    -- Supabase grants these by default; a stock Postgres does not.
    GRANT SELECT, INSERT, UPDATE ON public.challenges TO authenticated;
    SET LOCAL ROLE authenticated;
    ${asAuthUser(SARA)}
    INSERT INTO public.challenges (id, challenger_id, challenged_id, target_xp, duration_days, status, challenger_progress, winner_id)
      VALUES ('${RACE}', '${SARA}', '${OMAR}', 100, 7, 'active', 99, '${SARA}');`;
  const accept = `${asAuthUser(OMAR)} SELECT 'answer:' || public.respond_to_challenge('${RACE}', true);`;

  it("starts from nothing, counts both sides after it is accepted, and stops at the first to the target", () => {
    const out = runSql(`
      ${start}
      ${row}
      DO $$ BEGIN PERFORM public.award_xp(30); END $$;
      ${row}
      ${accept}
      DO $$ BEGIN PERFORM public.award_xp(40); END $$;
      ${asAuthUser(SARA)}
      DO $$ BEGIN PERFORM public.award_xp(60); END $$;
      ${row}
      DO $$ BEGIN PERFORM public.award_xp(60); END $$;
      ${row}
      ${asAuthUser(OMAR)}
      DO $$ BEGIN PERFORM public.award_xp(500); END $$;
      ${row}
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual([
      "race:pending:0:0:none",
      "race:pending:0:0:none",
      "answer:active",
      "race:active:60:40:none",
      "race:completed:100:40:sara",
      "race:completed:100:40:sara",
    ]);
  });

  it("lets only the challenged learner answer, once, and nobody write the score", () => {
    const out = runSql(`
      ${start}
      ${attemptSql("own", `PERFORM public.respond_to_challenge('${RACE}', true)`)}
      ${accept}
      ${attemptSql("again", `PERFORM public.respond_to_challenge('${RACE}', false)`)}
      UPDATE public.challenges SET challenged_progress = 100, winner_id = '${OMAR}' WHERE id = '${RACE}';
      SELECT line FROM outcomes ORDER BY line;
      ${row}
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual(["answer:active", "again:P0002", "own:P0002", "race:active:0:0:none"]);
  });

  it("counts nothing once the time is up", () => {
    const out = runSql(`
      ${start}
      ${accept}
      RESET ROLE;
      UPDATE public.challenges SET expires_at = now() - interval '1 minute' WHERE id = '${RACE}';
      DO $$ BEGIN PERFORM public.award_xp(100); END $$;
      ${row}
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual(["answer:active", "race:active:0:0:none"]);
  });
});

/** Asking for an invite (20261225100000_invite_requests.sql). */
describe.skipIf(!DATABASE_URL)("invite requests", () => {
  const ADMIN = "00000000-0000-4000-8000-00000000d001";
  const NEWCOMER = "00000000-0000-4000-8000-00000000d002";
  const asVisitor = `RESET ROLE; SET LOCAL ROLE anon; ${setClaims({ role: "anon" })}`;
  const as = (id: string) => `RESET ROLE; SET LOCAL ROLE authenticated; ${asAuthUser(id)}`;
  const open = `
    BEGIN;
    CREATE TEMP TABLE outcomes (line text) ON COMMIT DROP;
    GRANT ALL ON outcomes TO anon, authenticated;
    INSERT INTO auth.users (id) VALUES ('${ADMIN}'), ('${NEWCOMER}') ON CONFLICT DO NOTHING;
    INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}', 'admin') ON CONFLICT DO NOTHING;`;
  const requestId = "(SELECT id FROM public.invite_requests WHERE email = 'new@example.com')";

  it("takes an address once from a visitor, who cannot read the list back", () => {
    const out = runSql(`
      ${open}
      ${asVisitor}
      SELECT 'asked:' || public.request_invite(' New@Example.com ', 'abcd2345');
      SELECT 'asked again:' || public.request_invite('new@example.com');
      ${attemptSql("not an address", "PERFORM public.request_invite('nope')")}
      ${attemptSql("reading", "PERFORM 1 FROM public.invite_requests")}
      ${as(NEWCOMER)}
      SELECT 'learner sees:' || count(*) FROM public.invite_requests;
      ${as(ADMIN)}
      SELECT 'admin sees:' || string_agg(email || '/' || referral_code, ',') FROM public.invite_requests;
      SELECT line FROM outcomes ORDER BY line;
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual([
      "asked:true",
      "asked again:true",
      "learner sees:0",
      "admin sees:new@example.com/ABCD2345",
      "not an address:22023",
      "reading:42501",
    ]);
  });

  it("gives an admin one code per person, and forgets the address once the code is used", () => {
    const out = runSql(`
      ${open}
      ${asVisitor}
      DO $$ BEGIN PERFORM public.request_invite('new@example.com'); END $$;
      ${as(NEWCOMER)}
      ${attemptSql("learner invites", "PERFORM public.invite_requester(gen_random_uuid())")}
      ${as(ADMIN)}
      SELECT 'same code:' || (public.invite_requester(${requestId}) = public.invite_requester(${requestId}));
      SELECT 'codes:' || count(*) || ':' || bool_and(max_uses = 1 AND code ~ '^[A-Z2-9]{10}$') FROM public.invite_codes WHERE note = 'Invite request';
      RESET ROLE;
      CREATE TEMP TABLE the_code ON COMMIT DROP AS SELECT code FROM public.invite_codes WHERE note = 'Invite request';
      GRANT SELECT ON the_code TO authenticated;
      ${as(NEWCOMER)}
      DO $$ BEGIN PERFORM public.redeem_invite_code((SELECT code FROM the_code)); END $$;
      RESET ROLE;
      SELECT 'kept:' || count(*) FROM public.invite_requests;
      SELECT line FROM outcomes;
      ROLLBACK;
    `);
    expect(sqlLines(out)).toEqual(["same code:true", "codes:1:true", "kept:0", "learner invites:42501"]);
  });
});
