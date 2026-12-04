// video-debrief — talk a learner through an English video they have just watched.
//
// Two actions, one body shape `{ action, videoId, … }`:
//
//   plan  → what this session will cover: its steps, the word quiz (built from
//           the English words the learner saved or looked up in this video,
//           topped up from its key vocabulary, each with Arabic meanings to
//           choose from) and the English lines to shadow. Generates the
//           video's study guide first if it has none.
//   chat  → one streamed tutor turn for `step`, given the conversation so far.
//
// The tutor teaches ENGLISH: it speaks simple English pitched at the learner's
// CEFR band and falls back to their own dialect when they are stuck
// (`streamBrain({ target: 'english' })` adds the English identity and the
// Arabic-speaker interference guidance). Its knowledge of the video comes from
// the cached study guide, and the learner's marks are read here from the
// database on every request — never taken from the body, which only says which
// video, which step, and what was said. Subscribers only. A video with no
// spoken English (an older bridged Arabic video) answers 422 no_transcript.
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceDailyCap, isAdminUser, requireActiveSubscription } from "../_shared/usageCap.ts";
import { BrainHttpError, streamBrain } from "../_shared/aiBrain.ts";
import { DEFAULT_CHAT } from "../_shared/modelRegistry.ts";
import { getDialectLabel, type Dialect } from "../_shared/dialectHelpers.ts";
import { DIALECTS, lastTurns, oneOf } from "../_shared/inputLimits.ts";
import { buildLearnerProfile, renderProfileForPrompt } from "../_shared/learnerProfile.ts";
import {
  ensureStudyGuide,
  STUDY_GUIDE_VIDEO_COLUMNS,
  studyGuideAdmin,
  type StudyGuideVideo,
  videoDialect,
} from "../_shared/videoStudyGuide.ts";
import {
  buildWordQuiz,
  debriefSystemPrompt,
  isDebriefStep,
  normalizeCefr,
  pickShadowLines,
  planSteps,
  savedWordsForVideo,
  selectFocusWords,
  spokenLines,
  stepKickoff,
  type DebriefLine,
  type LookupRow,
  type SavedWordRow,
} from "../_shared/videoDebriefCore.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Turns of history a request may carry, and characters per turn. */
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 2000;
/** Words the quiz asks about. */
const QUIZ_SIZE = 5;
/** Lines the learner shadows. */
const SHADOW_COUNT = 2;

const PAYWALL = "Talking a video through with the tutor is available on a paid plan.";
/**
 * Tutor turns a day. A debrief is about fifteen; these allow several a day
 * and stop a runaway client or a script from spending without bound.
 */
const CHAT_TURNS_PER_DAY = { standard: 150, allin: 300 } as const;

/** The request's JSON object; anything else (no body, `null`, an array) reads as empty. */
async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

// Learner-facing messages: simple Modern Standard Arabic.
const NO_TRANSCRIPT = "لا يوجد نص إنجليزي لهذا الفيديو حتى الآن.";
const GUIDE_UNAVAILABLE = "تعذّر تجهيز جلسة هذا الفيديو الآن. حاول مرة أخرى بعد دقيقة.";

function json(body: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * The shared subscription gate answers a free learner with a message about
 * another feature; this one says what is being refused. Other refusals (401)
 * pass through unchanged.
 */
async function withPaywallMessage(response: Response, corsHeaders: Record<string, string>): Promise<Response> {
  if (response.status !== 403) return response;
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return json({ ...body, message: PAYWALL }, 403, corsHeaders);
}

/**
 * The English words this learner saved from this video, and the ones they
 * looked up.
 *
 * Saved words are read twice over: by `source_video_id` for everything saved
 * since that column exists, and by English sentence for the older "discover"
 * rows that never said which video they came from. Each query fails soft, so
 * a project that has not applied the migration yet still gets the sentence
 * match and simply no look-ups.
 */
async function loadMarks(userId: string, videoId: string, lines: DebriefLine[]) {
  const supabase = studyGuideAdmin();
  const columns = "id, word_english, word_arabic, sentence_english, sentence_text, source";
  const discoverRows = async () => {
    const query = (select: string) =>
      supabase
        .from("user_vocabulary")
        .select(select)
        .eq("user_id", userId)
        .eq("source", "discover")
        .order("created_at", { ascending: false })
        .limit(400);
    const withVideo = await query(`${columns}, source_video_id`);
    return withVideo.error ? await query(columns) : withVideo;
  };
  const [linked, legacy, lookups] = await Promise.all([
    supabase
      .from("user_vocabulary")
      .select(`${columns}, source_video_id`)
      .eq("user_id", userId)
      .eq("source_video_id", videoId)
      .order("created_at", { ascending: false })
      .limit(50),
    discoverRows(),
    supabase
      .from("video_word_lookups")
      .select("word_english, word_arabic, line_id")
      .eq("user_id", userId)
      .eq("video_id", videoId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const saved: SavedWordRow[] = [];
  const seen = new Set<string>();
  const keep = (rows: SavedWordRow[]) => {
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      saved.push(row);
    }
  };
  if (!linked.error) keep((linked.data ?? []) as unknown as SavedWordRow[]);
  if (!legacy.error) keep(savedWordsForVideo((legacy.data ?? []) as unknown as SavedWordRow[], videoId, lines));
  return {
    saved,
    lookups: lookups.error ? [] : ((lookups.data ?? []) as unknown as LookupRow[]),
  };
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
    console.warn("[video-debrief] profile unavailable:", e instanceof Error ? e.message : e);
    return { level: null, block: "" };
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const gate = await requireActiveSubscription(req, corsHeaders);
  if (gate.limited) return await withPaywallMessage(gate.response, corsHeaders);
  const userId = gate.userId;

  try {
    const body = await readBody(req);
    const action = body.action === "chat" ? "chat" : body.action === "plan" ? "plan" : null;
    const videoId = typeof body.videoId === "string" ? body.videoId : "";
    if (!action) return json({ error: "action must be plan or chat" }, 400, corsHeaders);
    if (!UUID.test(videoId)) return json({ error: "videoId is required" }, 400, corsHeaders);
    // Validated before anything is read or generated.
    const step = body.step;
    if (action === "chat" && !isDebriefStep(step)) return json({ error: "step is required" }, 400, corsHeaders);

    const { data, error } = await studyGuideAdmin()
      .from("discover_videos")
      .select(STUDY_GUIDE_VIDEO_COLUMNS)
      .eq("id", videoId)
      .maybeSingle();
    if (error) throw error;
    const video = data as StudyGuideVideo | null;
    // Learners see published videos only; staff preview the rest, as on the video page.
    if (!video || (video.published !== true && !(await isAdminUser(userId)))) {
      return json({ error: "not_found" }, 404, corsHeaders);
    }

    const lines = spokenLines(video.transcript_lines);
    if (lines.length === 0) {
      return json({ error: "no_transcript", message: NO_TRANSCRIPT }, 422, corsHeaders);
    }

    // The tutor's Arabic is the learner's own dialect, which the client sends;
    // the video's is the fallback for an older client.
    const dialect = oneOf(body.dialect, DIALECTS, videoDialect(video));
    const [ensured, marks, learner] = await Promise.all([
      ensureStudyGuide(video, lines),
      loadMarks(userId, video.id, lines),
      learnerContext(userId, dialect),
    ]);
    if (!ensured) {
      return json({ error: "guide_unavailable", message: GUIDE_UNAVAILABLE }, 503, corsHeaders);
    }

    const { guide } = ensured;
    const focus = selectFocusWords({
      saved: marks.saved,
      lookups: marks.lookups,
      keyVocabulary: video.vocabulary,
      lines,
      max: QUIZ_SIZE,
    });
    // Seeded by learner and video, so the quiz the plan showed is the quiz the
    // chat is told about on every later turn.
    const quiz = buildWordQuiz(focus, video.vocabulary, `${userId}:${video.id}`);
    const shadow = pickShadowLines(lines, guide.shadow_picks, focus, SHADOW_COUNT);
    const steps = planSteps({ quizCount: quiz.length, shadowCount: shadow.length });
    const level = normalizeCefr(learner.level ?? video.cefr_level);

    if (action === "plan") {
      return json(
        {
          video: { id: video.id, title: video.title, dialect, cefrLevel: video.cefr_level ?? null },
          level,
          steps,
          quiz,
          shadow,
          marked: {
            saved: focus.filter((f) => f.source === "saved").length,
            lookedUp: focus.filter((f) => f.source === "looked_up").length,
          },
          questionCount: guide.comprehension.length,
          preparedNow: ensured.generated,
        },
        200,
        corsHeaders,
      );
    }

    if (!isDebriefStep(step)) return json({ error: "step is required" }, 400, corsHeaders);
    const cap = await enforceDailyCap(req, "video-debrief", 0, corsHeaders, CHAT_TURNS_PER_DAY);
    if (cap.limited) return cap.response;
    const messages = lastTurns(body.messages, MAX_MESSAGES, MAX_MESSAGE_CHARS);
    // A step opens with the tutor speaking, so there is no learner message to
    // answer yet; this stands in for one.
    if (messages.length === 0 || messages[messages.length - 1].role === "assistant") {
      messages.push({ role: "user", content: stepKickoff(step) });
    }

    return await streamBrain({
      purpose: "video_debrief",
      dialect,
      target: "english",
      cefr: level,
      messages,
      systemPromptExtra: debriefSystemPrompt({
        step,
        steps: steps.includes(step) ? steps : [...steps, step],
        dialectLabel: getDialectLabel(dialect),
        level,
        title: video.title,
        culturalContext: video.cultural_context,
        guide,
        lines,
        quiz,
        shadow,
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
    console.error("video-debrief error", err);
    return json({ error: "internal_error" }, 500, corsHeaders);
  }
});
