// The reads behind the assistant's learner snapshot (learnerSnapshotCore.ts).
// Bounded, in parallel, and each fails on its own; the whole never throws.
import { SHARED_MODULE } from "./sharedModule.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import type { Dialect } from "./dialectTypes.ts";
import { buildSnapshot, SNAPSHOT_LIST_LIMIT, type LearnerSnapshot } from "./learnerSnapshotCore.ts";

type Row = Record<string, unknown>;
interface Result {
  data: unknown;
  count?: number | null;
  error: { message: string } | null;
}

async function settle(label: string, query: PromiseLike<unknown>): Promise<Result | null> {
  try {
    const result = (await query) as Result;
    if (!result.error) return result;
    console.warn(`[learnerSnapshot] ${label}:`, result.error.message);
  } catch (err) {
    console.warn(`[learnerSnapshot] ${label} threw:`, err);
  }
  return null;
}

const rows = (result: Result | null): Row[] => (Array.isArray(result?.data) ? (result.data as Row[]) : []);

export async function readLearnerSnapshot(
  userId: string,
  dialect: Dialect,
  now = new Date(),
): Promise<LearnerSnapshot | null> {
  if (!userId) return null;
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const head = { count: "exact", head: true } as const;
    const iso = now.toISOString();
    const levelColumn = `placement_level_${dialect.toLowerCase()}`;
    const [profile, words, phrases, course, weak, errors] = await Promise.all([
      settle(
        "profiles",
        db.from("profiles").select(`placement_level, proficiency_level, ${levelColumn}`).eq("user_id", userId).maybeSingle(),
      ),
      settle(
        "user_vocabulary",
        db.from("user_vocabulary").select("id", head).eq("user_id", userId).eq("dialect", dialect).lte("next_review_at", iso),
      ),
      settle(
        "user_phrases",
        db.from("user_phrases").select("id", head).eq("user_id", userId).eq("dialect", dialect).lte("next_review_at", iso),
      ),
      settle(
        "word_reviews",
        db.from("word_reviews")
          .select("id, vocabulary_words!inner(dialect_module)", head)
          .eq("user_id", userId)
          .in("vocabulary_words.dialect_module", [dialect, SHARED_MODULE])
          .lte("next_review_at", iso),
      ),
      settle(
        "weak words",
        db.from("user_vocabulary")
          .select("word_english, word_arabic")
          .eq("user_id", userId)
          .eq("dialect", dialect)
          .or("is_leech.eq.true,lapses.gte.2")
          .order("lapses", { ascending: false })
          .limit(SNAPSHOT_LIST_LIMIT * 2),
      ),
      settle(
        "learner_errors",
        db.from("learner_errors")
          .select("target_text, produced_text, error_kind")
          .eq("user_id", userId)
          .eq("dialect", dialect)
          .is("resolved_at", null)
          .order("created_at", { ascending: false })
          .limit(SNAPSHOT_LIST_LIMIT * 3),
      ),
    ]);

    const p = (profile?.data ?? {}) as Row;
    const level = [p[levelColumn], p.placement_level, p.proficiency_level].find(
      (v): v is string => typeof v === "string" && v !== "",
    );
    return buildSnapshot({
      level: level ?? null,
      dueCounts: [words, phrases, course].map((r) => (typeof r?.count === "number" ? r.count : null)),
      weakRows: rows(weak),
      errorRows: rows(errors),
    });
  } catch (err) {
    console.warn("[learnerSnapshot] unavailable", err);
    return null;
  }
}
