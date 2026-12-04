// daily-recap — go over a learner's yesterday (or last week) of English
// practice with the tutor, the next morning.
//
// Four actions, one body shape `{ action, dialect, localDate, tzOffsetMinutes, … }`:
//
//   summary  → is there anything to recap, and what: counts and an MSA
//              headline for the strip at the bottom of the screen, plus
//              whether today's session was already done. Model-free; any
//              signed-in learner.
//   plan     → the session: its steps, the quiz on the learner's own English
//              words, the slips to fix, the lines to shadow, and the notes the
//              tutor reads from. Built once per learner, dialect and local day
//              and stored in learner_recaps; rebuilt identically when it
//              cannot be stored. Subscribers only.
//   chat     → one streamed tutor turn for `step`, given the conversation so far.
//   complete → record how the session went.
//
// `dialect` is the learner's own dialect (their L1): it picks which of their
// rows are read and which dialect the tutor's Arabic is in. The tutor teaches
// English (`streamBrain({ target: 'english' })`). The client says only what its
// clock reads, which dialect, which step, and what was said; everything the
// tutor knows about the learner's day is read here from the database.
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceDailyCap, requireActiveSubscription } from "../_shared/usageCap.ts";
import { BrainHttpError, streamBrain } from "../_shared/aiBrain.ts";
import { DEFAULT_CHAT } from "../_shared/modelRegistry.ts";
import { getDialectLabel, type Dialect } from "../_shared/dialectHelpers.ts";
import { DIALECTS, lastTurns, oneOf } from "../_shared/inputLimits.ts";
import { buildLearnerProfile, renderProfileForPrompt } from "../_shared/learnerProfile.ts";
import { studyGuideAdmin } from "../_shared/videoStudyGuide.ts";
import { resolveRecapWindow } from "../_shared/recapWindow.ts";
import {
  buildRecapPlan,
  countWindow,
  isRecapStep,
  parseStoredPlan,
  recapBounds,
  recapHeadline,
  recapStepKickoff,
  recapSystemPrompt,
  sanitizeOutcome,
  windowHasContent,
  type RecapPlan,
} from "../_shared/recapCore.ts";

/** Turns of history a request may carry, and characters per turn. */
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 2000;
/** Words the quiz asks about, and lines the learner shadows. */
const QUIZ_SIZE = 6;
const SHADOW_COUNT = 2;

const PAYWALL = "Going over your day with the tutor is available on a paid plan.";
// Learner-facing messages: simple Modern Standard Arabic.
const SIGN_IN = "سجّل الدخول لترى خلاصتك.";
const NOTHING = "لا يوجد ما نراجعه بعد. شاهد مقطعًا أو احفظ بعض الكلمات، وستجد خلاصتك غدًا.";

type RecapStatus = "ready" | "completed";

interface StoredRecap {
  plan: RecapPlan;
  status: RecapStatus;
}

function json(body: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** The shared subscription gate's 403 names another feature; say what is being refused. */
async function withPaywallMessage(response: Response, corsHeaders: Record<string, string>): Promise<Response> {
  if (response.status !== 403) return response;
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return json({ ...body, message: PAYWALL }, 403, corsHeaders);
}

/** Tutor turns a day: a recap is about fifteen. A backstop on spend, not a quota anyone should meet. */
const CHAT_TURNS_PER_DAY = { standard: 100, allin: 200 } as const;

/** The request's JSON object; anything else (no body, `null`, an array) reads as empty. */
async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function dialectOf(body: Record<string, unknown>): Dialect {
  return oneOf(body.dialect, DIALECTS, "Gulf");
}

/**
 * Today's row for this learner and dialect.
 *
 * Three outcomes kept apart, because they call for different writes: no row
 * (build and store one), a row whose plan cannot be read (an older version:
 * rebuild the plan but keep its status), and a read that failed (build, but
 * write nothing: the row may be a completed one).
 */
type LoadedRecap =
  | { kind: "found"; recap: StoredRecap }
  | { kind: "unreadable"; status: RecapStatus }
  | { kind: "absent" }
  | { kind: "failed" };

async function loadRecap(userId: string, dialect: string, date: string): Promise<LoadedRecap> {
  try {
    const { data, error } = await studyGuideAdmin()
      .from("learner_recaps")
      .select("plan, status")
      .eq("user_id", userId)
      .eq("dialect", dialect)
      .eq("recap_date", date)
      .maybeSingle();
    if (error) {
      console.warn("[daily-recap] stored recap unavailable:", error.message);
      return { kind: "failed" };
    }
    if (!data) return { kind: "absent" };
    const row = data as { plan: unknown; status: string };
    const status: RecapStatus = row.status === "completed" ? "completed" : "ready";
    const plan = parseStoredPlan(row.plan);
    return plan ? { kind: "found", recap: { plan, status } } : { kind: "unreadable", status };
  } catch (err) {
    console.warn("[daily-recap] stored recap unavailable:", err instanceof Error ? err.message : err);
    return { kind: "failed" };
  }
}

/** A status the summary can report from a load, `none` when there is no usable row. */
function loadedStatus(loaded: LoadedRecap): RecapStatus | "none" {
  if (loaded.kind === "found") return loaded.recap.status;
  if (loaded.kind === "unreadable") return loaded.status;
  return "none";
}

/**
 * Keep the plan, so every later turn and the strip read the same session.
 * False when it could not be kept.
 *
 * A new row starts `ready`. Replacing an unreadable plan touches the plan
 * only: a recap the learner finished stays finished.
 */
async function storeRecap(userId: string, plan: RecapPlan, replacing: boolean): Promise<boolean> {
  try {
    const now = new Date().toISOString();
    const { error } = replacing
      ? await studyGuideAdmin()
        .from("learner_recaps")
        .update({ plan, window_days: plan.windowDays, updated_at: now })
        .eq("user_id", userId)
        .eq("dialect", plan.dialect)
        .eq("recap_date", plan.date)
      : await studyGuideAdmin()
        .from("learner_recaps")
        .upsert(
          {
            user_id: userId,
            dialect: plan.dialect,
            recap_date: plan.date,
            window_days: plan.windowDays,
            plan,
            status: "ready",
            updated_at: now,
          },
          // A row that appeared since the read (a second tab) is left alone.
          { onConflict: "user_id,dialect,recap_date", ignoreDuplicates: true },
        );
    if (error) {
      console.warn("[daily-recap] plan not stored:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[daily-recap] plan not stored:", err instanceof Error ? err.message : err);
    return false;
  }
}

async function completeRecap(userId: string, dialect: string, date: string, outcome: unknown): Promise<boolean> {
  try {
    const { data, error } = await studyGuideAdmin()
      .from("learner_recaps")
      .update({ status: "completed", outcome, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("dialect", dialect)
      .eq("recap_date", date)
      .select("id");
    if (error) {
      console.warn("[daily-recap] completion not stored:", error.message);
      return false;
    }
    return Array.isArray(data) && data.length > 0;
  } catch (err) {
    console.warn("[daily-recap] completion not stored:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** The learner's English level, and their profile block for the prompt (English side first). */
async function learnerContext(userId: string, dialect: Dialect) {
  try {
    const profile = await buildLearnerProfile({ userId, dialect });
    return {
      level: profile.level,
      block: renderProfileForPrompt(profile, { includeWeak: false, includeInterests: true, target: "english" }),
    };
  } catch (e) {
    console.warn("[daily-recap] profile unavailable:", e instanceof Error ? e.message : e);
    return { level: null, block: "" };
  }
}

/**
 * Today's plan: the stored one, or a fresh one from the window.
 *
 * Null when there is nothing to recap. `stored` says whether the plan is in
 * the table — false on a project that has not applied the migration, where
 * the same plan is simply rebuilt on each request.
 */
async function planFor(
  userId: string,
  dialect: Dialect,
  input: { localDate?: unknown; tzOffsetMinutes?: unknown },
): Promise<{ plan: RecapPlan; status: RecapStatus; stored: boolean } | null> {
  const today = recapBounds({ ...input, days: 1 }).localDate;
  const loaded = await loadRecap(userId, dialect, today);
  if (loaded.kind === "found") return { ...loaded.recap, stored: true };

  const [window, learner] = await Promise.all([
    resolveRecapWindow({ userId, dialect, input, depth: "full", prepareGuides: 1 }),
    learnerContext(userId, dialect),
  ]);
  if (!windowHasContent(window)) return null;
  const plan = buildRecapPlan(window, {
    level: learner.level,
    // Seeded by learner and day, so the quiz the plan showed is the quiz the
    // chat is told about on every later turn, stored or not.
    seed: `${userId}:${window.bounds.localDate}`,
    quizSize: QUIZ_SIZE,
    shadowCount: SHADOW_COUNT,
  });
  if (loaded.kind === "failed") return { plan, status: "ready", stored: false };
  const stored = await storeRecap(userId, plan, loaded.kind === "unreadable");
  return { plan, status: loaded.kind === "unreadable" ? loaded.status : "ready", stored };
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await readBody(req);
    const action = body.action;
    if (action !== "summary" && action !== "plan" && action !== "chat" && action !== "complete") {
      return json({ error: "action must be summary, plan, chat or complete" }, 400, corsHeaders);
    }
    const dialect = dialectOf(body);
    const input = { localDate: body.localDate, tzOffsetMinutes: body.tzOffsetMinutes };

    if (action === "summary") {
      const access = await requireActiveSubscription(req, corsHeaders);
      if (access.limited) {
        if (access.response.status === 401) return json({ error: "auth_required", message: SIGN_IN }, 401, corsHeaders);
        // No plan, no recap to offer: the strip and the Today task stay away
        // rather than leading to the paywall every day, and nothing is counted.
        const today = recapBounds({ ...input, days: 1 }).localDate;
        const counts = { videos: 0, words: 0, lookups: 0, slips: 0, lessons: 0, stories: 0, chats: 0 };
        return json(
          {
            date: today,
            windowDays: 1,
            hasContent: false,
            counts,
            headline: recapHeadline(counts, 1),
            firstVideo: null,
            status: "none",
            locked: true,
          },
          200,
          corsHeaders,
        );
      }
      const userId = access.userId;
      const window = await resolveRecapWindow({ userId, dialect, input, depth: "counts" });
      const counts = countWindow(window);
      const hasContent = windowHasContent(window);
      const status = hasContent ? loadedStatus(await loadRecap(userId, dialect, window.bounds.localDate)) : "none";
      return json(
        {
          date: window.bounds.localDate,
          windowDays: window.bounds.days,
          hasContent,
          counts,
          headline: recapHeadline(counts, window.bounds.days, window.challenge),
          firstVideo: window.videos[0]?.title ?? null,
          status,
        },
        200,
        corsHeaders,
      );
    }

    const gate = await requireActiveSubscription(req, corsHeaders);
    if (gate.limited) return await withPaywallMessage(gate.response, corsHeaders);
    const userId = gate.userId;

    if (action === "complete") {
      const today = recapBounds({ ...input, days: 1 }).localDate;
      const outcome = sanitizeOutcome(body.outcome);
      const stored = await completeRecap(userId, dialect, today, outcome);
      return json({ stored, date: today }, 200, corsHeaders);
    }

    // Validated before the window is read or a guide is written.
    const step = body.step;
    if (action === "chat" && !isRecapStep(step)) return json({ error: "step is required" }, 400, corsHeaders);

    const session = await planFor(userId, dialect, input);
    if (!session) return json({ error: "nothing_to_recap", message: NOTHING }, 422, corsHeaders);
    const { plan } = session;

    if (action === "plan") {
      return json({ ...plan, status: session.status, stored: session.stored }, 200, corsHeaders);
    }

    if (!isRecapStep(step)) return json({ error: "step is required" }, 400, corsHeaders);
    const cap = await enforceDailyCap(req, "daily-recap", 0, corsHeaders, CHAT_TURNS_PER_DAY);
    if (cap.limited) return cap.response;
    const messages = lastTurns(body.messages, MAX_MESSAGES, MAX_MESSAGE_CHARS);
    // A step opens with the tutor speaking, so there is no learner message to
    // answer yet; this stands in for one.
    if (messages.length === 0 || messages[messages.length - 1].role === "assistant") {
      messages.push({ role: "user", content: recapStepKickoff(step) });
    }
    const learner = await learnerContext(userId, dialect);

    return await streamBrain({
      purpose: "daily_recap",
      dialect,
      target: "english",
      cefr: plan.level,
      messages,
      systemPromptExtra: recapSystemPrompt({
        step,
        plan: plan.steps.includes(step) ? plan : { ...plan, steps: [...plan.steps, step] },
        dialectLabel: getDialectLabel(dialect),
        learnerBlock: learner.block,
      }),
      model: DEFAULT_CHAT,
      temperature: 0.6,
      maxTokens: step === "recap" ? 900 : 600,
      responseHeaders: corsHeaders,
      signal: req.signal,
    });
  } catch (err) {
    if (err instanceof BrainHttpError) {
      if (err.status === 429) return json({ error: "Rate limit reached. Please try again in a moment." }, 429, corsHeaders);
      if (err.status === 402) return json({ error: "AI credits exhausted. Please add credits in Settings." }, 402, corsHeaders);
    }
    console.error("daily-recap error", err);
    return json({ error: "internal_error" }, 500, corsHeaders);
  }
});
