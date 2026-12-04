import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fixtureJwt, jsonRequest, loadFunction } from "./harness.ts";
import { chatCompletion, json, sseCompletion, type UpstreamHandler } from "./upstreams.ts";
import { STUDY_GUIDE_VERSION, spokenLines, transcriptHash } from "../_shared/videoDebriefCore.ts";
import {
  RECAP_STEP_LABELS,
  RECAP_VERSION,
  recapHeadline,
  sanitizeOutcome,
  windowLabel,
  windowTitle,
} from "../_shared/recapCore.ts";

/**
 * daily-recap — going over a learner's yesterday of English practice with the
 * tutor — and the window it is built from (`_shared/recapWindow.ts`). Ported
 * from Hikaya with the direction inverted.
 *
 * The contracts worth pinning are the ones a learner would feel:
 *
 *   - "yesterday" is the learner's own day, read from the database for the
 *     window the client's clock describes, and widened to the week when the
 *     day was empty rather than answering "nothing";
 *   - only English clips count: a bridged Arabic video is not part of the day;
 *   - the strip's summary is free, model-free and in MSA; the session is for
 *     subscribers;
 *   - the session is built from what *this learner* did — the English words
 *     through the lines they were said in, the look-ups, the grouped slips —
 *     stored once per day, and rebuilt identically when it cannot be stored;
 *   - a chat turn teaches English, carries the learner's notes and the step,
 *     never the whole transcript, and a finished session is recorded.
 */

const USER = "00000000-0000-4000-8000-000000000001";
const VIDEO = "dddddddd-0000-4000-8000-000000000001";
const DAY = 86_400_000;

// The clock the client reports: today in UTC. The window is then yesterday
// [00:00Z, 24:00Z), whatever the machine's own timezone.
const TODAY = new Date().toISOString().slice(0, 10);
const CLOCK = { localDate: TODAY, tzOffsetMinutes: 0 };
const todayMidnight = Date.parse(`${TODAY}T00:00:00.000Z`);
/** Noon, `n` days before today. */
const daysAgo = (n: number) => new Date(todayMidnight - n * DAY + DAY / 2).toISOString();

const LINES = [
  { id: "l1", english: "How are you today?", arabic: "شلونك اليوم؟", startMs: 0, endMs: 1800 },
  { id: "l2", english: "Honestly, I'm a bit tired.", arabic: "والله تعبان شوي", startMs: 1800, endMs: 3600 },
  { id: "l3", english: "Why? What happened?", arabic: "ليش؟ شصاير؟", startMs: 3600, endMs: 5200 },
  { id: "l4", english: "I didn't sleep well last night.", arabic: "ما نمت زين البارحة", startMs: 5200, endMs: 7600 },
  { id: "l5", english: "Go and rest, man.", arabic: "روح ارتاح يا ريال", startMs: 7600, endMs: 9400 },
];

const VOCAB = [
  { english: "tired", arabic: "تعبان" },
  { english: "last night", arabic: "البارحة" },
  { english: "rest", arabic: "يرتاح" },
];

const VIDEO_ROW = {
  id: VIDEO,
  title: "A tired friend",
  dialect: "Gulf",
  cefr_level: "A2",
  cultural_context: null,
  is_meme: false,
  vocabulary: VOCAB,
  grammar_points: [],
  transcript_lines: LINES,
  published: true,
  source: "upload",
};

/** What the guide model answers, when a watched video has no guide yet. */
const GENERATED = {
  summary_en: "Two friends greet; one is tired because he slept badly, and the other tells him to rest.",
  gist: { question_en: "Why is the man tired?", question_ar: "", answer_en: "He didn't sleep well.", lines: [4] },
  comprehension: [{ question_en: "What does his friend tell him to do?", question_ar: "", answer_en: "Go and rest.", lines: [5] }],
  shadow_picks: [{ line: 5, why: "A friendly everyday instruction." }],
  talking_points: [],
  key_phrases: [],
};

/** A stored guide that matches the fixture transcript. */
function currentGuideRow() {
  return {
    video_id: VIDEO,
    guide: {
      version: STUDY_GUIDE_VERSION,
      summary_en: "Stored summary of the tired friend.",
      gist: { question_en: "Stored gist?", question_ar: "", answer_en: "Stored answer.", line_ids: ["l4"] },
      comprehension: [],
      shadow_picks: [{ line_id: "l5", why: "Useful." }],
      talking_points: [],
      key_phrases: [],
    },
    transcript_hash: transcriptHash(spokenLines(LINES)),
    version: STUDY_GUIDE_VERSION,
  };
}

/** Everything the learner did, dated so a window can be laid over it. */
function activity(at: string) {
  return {
    views: [{ video_id: VIDEO, watched_at: at, completed: true }],
    saved: [
      {
        id: "vocab-1",
        word_english: "last night",
        word_arabic: "البارحة",
        sentence_english: "I didn't sleep well last night.",
        sentence_text: "ما نمت زين البارحة",
        source: "discover",
        source_video_id: VIDEO,
        created_at: at,
      },
      { id: "vocab-2", word_english: "coffee", word_arabic: "قهوة", sentence_english: null, source: "lesson", source_video_id: null, created_at: at },
    ],
    // Stored with no meaning: the clip's key vocabulary lends one.
    lookups: [{ video_id: VIDEO, word_english: "tired", word_arabic: null, line_id: "l2", created_at: at }],
    errors: [
      { target_text: "I want", produced_text: "I am want", error_kind: "copula", source: "sentence_coach", created_at: at },
      { target_text: "I want", produced_text: null, error_kind: "pronunciation", source: "shadow", created_at: at },
    ],
  };
}

type Row = Record<string, unknown>;

interface Store {
  recap: Row | null;
  recapUpserts: Row[];
  recapPatches: Row[];
  guideUpserts: Row[];
}

const emptyStore = (): Store => ({ recap: null, recapUpserts: [], recapPatches: [], guideUpserts: [] });

interface Options {
  activity?: ReturnType<typeof activity>;
  video?: Row | null;
  storedGuide?: Row | null;
  storedRecap?: Row | null;
  recapTable?: "ok" | "missing";
  subscribed?: boolean;
  roles?: string[];
  chats?: Row[];
  extra?: Record<string, UpstreamHandler>;
}

/** Rows inside the window a query asks for on `column`; every row when it asks for none. */
function windowed(rows: Row[], column: string): UpstreamHandler {
  return (request) => {
    const url = decodeURIComponent(request.url);
    const since = url.match(new RegExp(`${column}=gte\\.([^&]+)`))?.[1];
    const until = url.match(new RegExp(`${column}=lt\\.([^&]+)`))?.[1];
    if (!since || !until) return json(rows);
    return json(rows.filter((row) => String(row[column]) >= since && String(row[column]) < until));
  };
}

/** The model gateway: a tool call for a guide, a stream for a chat turn. */
function gateway(chatPieces: string[] = ["Yesterday you ", "watched a clip."]): UpstreamHandler {
  return async (request) => {
    const body = await request.clone().text();
    if (body.includes('"stream":true')) return sseCompletion(...chatPieces);
    return chatCompletion("", GENERATED);
  };
}

const MODEL_HOSTS = ["openrouter.ai", "ai.gateway.lovable.dev", "generativelanguage.googleapis.com"];
const isModelCall = (url: string) => MODEL_HOSTS.some((host) => url.includes(host));

function routes(opts: Options = {}, store: Store = emptyStore()): Record<string, UpstreamHandler> {
  const done = opts.activity ?? { views: [], saved: [], lookups: [], errors: [] };
  const video = opts.video === undefined ? VIDEO_ROW : opts.video;
  if (opts.storedRecap !== undefined) store.recap = opts.storedRecap;
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/subscribers": () => json(opts.subscribed === false ? null : { subscribed: true, subscription_end: null }),
    "/rest/v1/user_roles": (request) => {
      const roles = opts.roles ?? [];
      const url = decodeURIComponent(request.url);
      if (url.includes("&role=eq.")) {
        const wanted = url.match(/&role=eq\.([a-z_]+)/)?.[1] ?? "";
        return json(roles.includes(wanted) ? { role: wanted } : null);
      }
      return json([]);
    },
    "/rest/v1/profiles": () => json({ placement_level_gulf: "A2", placement_level: "A2" }),
    "/rest/v1/interference_rules": () => json([]),
    "/rest/v1/video_views": windowed(done.views, "watched_at"),
    "/rest/v1/discover_videos": (request) => {
      const url = decodeURIComponent(request.url);
      const ids = url.match(/id=in\.\(([^)]*)\)/)?.[1]?.split(",") ?? [];
      return json(video && ids.includes(String(video.id)) ? [video] : []);
    },
    "/rest/v1/video_study_guides": async (request) => {
      if (request.method === "POST") {
        store.guideUpserts.push(JSON.parse(await request.text()) as Row);
        return json(null, 201);
      }
      return json(opts.storedGuide ? [opts.storedGuide] : []);
    },
    "/rest/v1/user_vocabulary": (request) => {
      const url = decodeURIComponent(request.url);
      if (url.includes("created_at=gte.")) return windowed(done.saved, "created_at")(request);
      if (url.includes("last_result=in.")) return json([]);
      return json([]); // the learner profile's deck queries
    },
    "/rest/v1/video_word_lookups": windowed(done.lookups, "created_at"),
    "/rest/v1/learner_errors": windowed(done.errors, "created_at"),
    "/rest/v1/lesson_progress": () => json([]),
    "/rest/v1/story_progress": () => json([]),
    "/rest/v1/daily_vocab_stories": () => json([]),
    "/rest/v1/saved_chat_conversations": () => json(opts.chats ?? []),
    "/rest/v1/daily_challenge_completions": () => json([]),
    "/rest/v1/learner_recaps": async (request) => {
      if (opts.recapTable === "missing") {
        return json({ code: "42P01", message: 'relation "public.learner_recaps" does not exist' }, 404);
      }
      if (request.method === "POST") {
        const row = JSON.parse(await request.text()) as Row;
        store.recapUpserts.push(row);
        store.recap = row;
        return json(null, 201);
      }
      if (request.method === "PATCH") {
        const patch = JSON.parse(await request.text()) as Row;
        store.recapPatches.push(patch);
        if (!store.recap) return json([]);
        store.recap = { ...store.recap, ...patch };
        return json([{ id: "recap-1" }]);
      }
      return json(store.recap);
    },
    "/rest/v1/llm_usage_logs": () => json({}, 201),
    "/rest/v1/feature_metrics": () => json({}, 201),
    ...Object.fromEntries(MODEL_HOSTS.map((h) => [h, gateway()])),
    ...opts.extra,
  };
}

async function call(body: unknown, upstreams: Record<string, UpstreamHandler>, jwt?: string | null) {
  const fn = await loadFunction("daily-recap", { upstreams });
  try {
    const response = await fn.handler(jsonRequest("daily-recap", body, jwt === undefined ? {} : { jwt }));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // A stream; the text carries it.
    }
    return {
      status: response.status,
      body: parsed,
      text,
      calls: fn.calls.map((c) => ({ url: c.url, method: c.method, body: c.body ?? "" })),
    };
  } finally {
    fn.restore();
  }
}

type Calls = Array<{ url: string; method: string; body: string }>;
const modelCalls = (calls: Calls) => calls.filter((c) => isModelCall(c.url));
const readsOf = (calls: Calls, table: string) => calls.filter((c) => c.url.includes(`/rest/v1/${table}`) && c.method === "GET");

function streamed(calls: Calls) {
  const sent = calls.find((c) => isModelCall(c.url) && c.body.includes('"stream":true'));
  assert(sent, "no streamed model call was made");
  return JSON.parse(sent.body) as { messages: Array<{ role: string; content: unknown }> };
}

function systemPromptOf(calls: Calls): string {
  return streamed(calls).messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
    .join("\n");
}

function messagesOf(calls: Calls) {
  return streamed(calls).messages as Array<{ role: string; content: string }>;
}

interface QuizItem {
  english: string;
  arabic: string;
  source: string;
  vocabularyId?: string;
  lineId?: string;
  videoId?: string;
  options: string[];
  answerIndex: number;
}

const ARABIC = /[؀-ۿ]/;

// ── The pure half: what the learner reads ───────────────────────────────────

const DIALECT_TELLS = ["عندك", "وش", "إيش", "ايش", "ليش", "كذا", "دحين", "عشان", "مش", "ازاي", "بدي", "هيك"];

function assertPlainMsa(label: string) {
  assert(ARABIC.test(label), `${label} is not Arabic`);
  const words = label.split(/[\s،؟.,!?:]+/).filter(Boolean);
  assertEquals(words.filter((w) => DIALECT_TELLS.includes(w)), [], `${label} has dialect words`);
}

Deno.test("the recap's step and window labels are Modern Standard Arabic", () => {
  assertEquals(RECAP_STEP_LABELS, {
    yesterday: "ماذا فعلت",
    retell: "احكِها بالإنجليزية",
    words: "الكلمات",
    slips: "الأخطاء",
    shadow: "قلها بصوتك",
    recap: "الخلاصة",
  });
  Object.values(RECAP_STEP_LABELS).forEach(assertPlainMsa);
  assertEquals(windowLabel(1), "أمس");
  assertEquals(windowLabel(7), "آخر سبعة أيام");
  assertEquals(windowTitle(1), "أمس");
  assertPlainMsa(windowLabel(14));
});

Deno.test("recapHeadline counts in MSA, agreeing with the number", () => {
  const none = { videos: 0, words: 0, lookups: 0, slips: 0, lessons: 0, stories: 0, chats: 0 };
  assertEquals(recapHeadline({ ...none, videos: 1, words: 2, slips: 1 }, 1), "أمس: فيديو واحد، كلمتان جديدتان، خطأ واحد");
  assertEquals(recapHeadline({ ...none, videos: 3, words: 4, slips: 12, lessons: 1 }, 7), "آخر سبعة أيام: 3 فيديوهات، 4 كلمات جديدة، 12 خطأً");
  assertEquals(recapHeadline({ ...none, lookups: 5 }, 1), "أمس: 5 كلمات بحثت عن معناها");
  assertEquals(recapHeadline(none, 1, { score: 3, max: 5 }), "أمس: تحدي اليوم");
  assertEquals(recapHeadline(none, 1), "أمس: لا شيء بعد");
  for (const headline of [recapHeadline({ ...none, videos: 2, chats: 2, stories: 11 }, 1), recapHeadline(none, 7)]) {
    assertPlainMsa(headline);
  }
});

Deno.test("sanitizeOutcome keeps the English word as the key and drops what a client may not say", () => {
  const outcome = sanitizeOutcome({
    quiz: [
      { english: "last night", arabic: "البارحة", correct: false, chosen: "زين", userId: "someone-else" },
      { arabic: "بلا كلمة", correct: true },
    ],
    shadow: [{ lineNumber: 4, english: "I didn't sleep well last night.", score: 140, heard: "i didn't sleep" }],
    stepsDone: ["yesterday", "gist"],
  });
  assertEquals(outcome, {
    quiz: [{ english: "last night", arabic: "البارحة", correct: false, chosen: "زين" }],
    shadow: [{ lineNumber: 4, english: "I didn't sleep well last night.", score: 100, heard: "i didn't sleep" }],
    stepsDone: ["yesterday"],
  });
});

// ── summary: the strip ──────────────────────────────────────────────────────

Deno.test("daily-recap turns an anonymous caller away from the summary", async () => {
  const { status, body } = await call({ action: "summary", dialect: "Gulf", ...CLOCK }, routes(), null);
  assertEquals(status, 401);
  assertEquals(body.error, "auth_required");
  assert(ARABIC.test(String(body.message)));
});

Deno.test("daily-recap offers nothing to a learner without a plan, and counts nothing for them", async () => {
  const { status, body, calls } = await call(
    { action: "summary", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), subscribed: false }),
  );
  assertEquals(status, 200);
  assertEquals(body.hasContent, false);
  assertEquals(body.status, "none");
  assertEquals(body.locked, true);
  assertEquals(body.date, TODAY);
  assertEquals(readsOf(calls, "video_views").length, 0);
});

Deno.test("daily-recap sums up yesterday for a subscriber, without a model", async () => {
  const { status, body, calls } = await call(
    { action: "summary", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)) }),
  );
  assertEquals(status, 200);
  assertEquals(body.hasContent, true);
  assertEquals(body.windowDays, 1);
  assertEquals(body.date, TODAY);
  assertEquals(body.counts, { videos: 1, words: 2, lookups: 1, slips: 1, lessons: 0, stories: 0, chats: 0 });
  assertEquals(body.headline, "أمس: فيديو واحد، كلمتان جديدتان، خطأ واحد");
  assertEquals(body.firstVideo, "A tired friend");
  assertEquals(body.status, "none");
  assertEquals(modelCalls(calls).length, 0);
  // No guide is read or written for the strip.
  assertEquals(readsOf(calls, "video_study_guides").length, 0);
});

Deno.test("daily-recap widens to the week when yesterday was empty", async () => {
  const { body } = await call({ action: "summary", dialect: "Gulf", ...CLOCK }, routes({ activity: activity(daysAgo(4)) }));
  assertEquals(body.hasContent, true);
  assertEquals(body.windowDays, 7);
  assertStringIncludes(String(body.headline), "آخر سبعة أيام:");
});

Deno.test("daily-recap says there is nothing yet when the week is empty too", async () => {
  const { body, calls } = await call({ action: "summary", dialect: "Gulf", ...CLOCK }, routes());
  assertEquals(body.hasContent, false);
  assertEquals(body.firstVideo, null);
  assertEquals(body.headline, "آخر سبعة أيام: لا شيء بعد");
  // Both rungs of the ladder were tried before giving up.
  assertEquals(readsOf(calls, "video_views").length, 2);
});

Deno.test("daily-recap leaves a clip from another dialect out of a Gulf learner's day", async () => {
  const { body } = await call(
    { action: "summary", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), video: { ...VIDEO_ROW, dialect: "Egyptian" } }),
  );
  assertEquals((body.counts as { videos: number }).videos, 0);
  // The look-up belonged to that clip, so it goes with it; the saved words stay.
  assertEquals((body.counts as { lookups: number }).lookups, 0);
  assertEquals((body.counts as { words: number }).words, 2);
});

Deno.test("daily-recap leaves a bridged Arabic clip out of the day", async () => {
  const summary = await call(
    { action: "summary", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), video: { ...VIDEO_ROW, source: "hakiya" } }),
  );
  assertEquals((summary.body.counts as { videos: number }).videos, 0);

  // A clip with no spoken English is left out whatever its source, and the
  // strip and the plan agree on it: the strip never promises a recap the
  // plan then has nothing for.
  const arabicOnly = { ...VIDEO_ROW, transcript_lines: [{ id: "a1", arabic: "شلونك", translation: "How are you", startMs: 0, endMs: 900 }] };
  const strip = await call(
    { action: "summary", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), video: arabicOnly }),
  );
  assertEquals((strip.body.counts as { videos: number }).videos, 0);

  const plan = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes({
      activity: activity(daysAgo(1)),
      video: arabicOnly,
    }),
  );
  assertEquals(plan.status, 200);
  assertEquals(plan.body.videos, []);
  assertEquals(modelCalls(plan.calls).length, 0);
  assert(!(plan.body.steps as string[]).includes("retell"));
});

// ── plan: who may have a session ────────────────────────────────────────────

Deno.test("daily-recap's session is for subscribers, and says so in its own words", async () => {
  const { status, body, calls } = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), subscribed: false }),
  );
  assertEquals(status, 403);
  assertEquals(body.error, "subscription_required");
  assertStringIncludes(String(body.message), "Going over your day");
  // Refused before anything is read.
  assertEquals(readsOf(calls, "video_views").length, 0);
});

Deno.test("daily-recap answers 422 when there is nothing to go over", async () => {
  const { status, body } = await call({ action: "plan", dialect: "Gulf", ...CLOCK }, routes());
  assertEquals(status, 422);
  assertEquals(body.error, "nothing_to_recap");
  assert(ARABIC.test(String(body.message)));
});

// ── plan: the session ───────────────────────────────────────────────────────

Deno.test("daily-recap builds the session from what the learner did, and stores it for the day", async () => {
  const store = emptyStore();
  const { status, body, calls } = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), storedGuide: currentGuideRow(), chats: [{ title: "About 'go and rest'" }] }, store),
  );
  assertEquals(status, 200);
  assertEquals(body.stored, true);
  assertEquals(body.status, "ready");
  assertEquals(body.windowDays, 1);
  assertEquals(body.date, TODAY);
  assertEquals(body.dialect, "Gulf");
  assertEquals(body.level, "A2");
  assertEquals(modelCalls(calls).length, 0);

  // The quiz: the English word saved from the video (through its line), the
  // look-up (its meaning lent by the clip's key vocabulary), then the word
  // saved in a lesson. Each with Arabic meanings to choose from.
  const quiz = body.quiz as QuizItem[];
  assertEquals(quiz.map((q) => q.english), ["last night", "tired", "coffee"]);
  assertEquals(quiz[0].source, "saved");
  assertEquals(quiz[0].vocabularyId, "vocab-1");
  assertEquals(quiz[0].lineId, "l4");
  assertEquals(quiz[0].videoId, VIDEO);
  assertEquals(quiz[1].source, "looked_up");
  assertEquals(quiz[1].arabic, "تعبان");
  assertEquals(quiz[2].vocabularyId, "vocab-2");
  for (const item of quiz) {
    assertEquals(item.options[item.answerIndex], item.arabic);
    assert(item.options.every((o) => ARABIC.test(o)), `options for ${item.english} are not Arabic`);
  }
  assertEquals(body.marked, { saved: 2, lookedUp: 1 });

  // The line to say: the English line carrying the saved word, from that video.
  const shadow = body.shadow as Array<{ lineId: string; english: string; videoId: string; videoTitle: string }>;
  assertEquals(shadow.map((s) => s.lineId), ["l4"]);
  assertEquals(shadow[0].english, "I didn't sleep well last night.");
  assertEquals(shadow[0].videoTitle, "A tired friend");

  // Two errors on one target are one slip, with the learner's own form kept.
  assertEquals(body.slips, [
    { target: "I want", produced: "I am want", kinds: ["copula", "pronunciation"], sources: ["sentence_coach", "shadow"], count: 2 },
  ]);
  assertEquals(body.steps, ["yesterday", "retell", "words", "slips", "shadow", "recap"]);

  // The video as the plan carries it: the stored guide's summary and only the cited lines.
  const videos = body.videos as Array<{ summary: string; excerpts: Array<{ n: number; english: string }>; lineCount: number }>;
  assertEquals(videos[0].summary, "Stored summary of the tired friend.");
  assertEquals(videos[0].lineCount, 5);
  assertEquals(videos[0].excerpts.map((l) => l.n), [1, 2, 3, 4, 5]);
  assertEquals(videos[0].excerpts[0].english, "How are you today?");
  assertEquals(body.chats, ["About 'go and rest'"]);
  assertEquals(body.openQuestions, []);

  // Stored under the learner's day, so every later turn reads the same plan.
  assertEquals(store.recapUpserts.length, 1);
  const stored = store.recapUpserts[0];
  assertEquals(stored.user_id, USER);
  assertEquals(stored.dialect, "Gulf");
  assertEquals(stored.recap_date, TODAY);
  assertEquals(stored.window_days, 1);
  assertEquals(stored.status, "ready");
  assertEquals((stored.plan as { version: number }).version, RECAP_VERSION);
});

Deno.test("daily-recap writes an English guide for a watched clip nobody has talked through yet", async () => {
  const store = emptyStore();
  const { body, calls } = await call({ action: "plan", dialect: "Gulf", ...CLOCK }, routes({ activity: activity(daysAgo(1)) }, store));
  const models = modelCalls(calls);
  assertEquals(models.length, 1);
  assertStringIncludes(models[0].body, "Arabic speakers learning English");
  assertEquals(store.guideUpserts.length, 1);
  assertEquals(store.guideUpserts[0].video_id, VIDEO);
  const videos = body.videos as Array<{ summary: string }>;
  assertEquals(videos[0].summary, GENERATED.summary_en);
});

Deno.test("daily-recap reuses the day's stored session without re-reading the window", async () => {
  const plan = {
    version: RECAP_VERSION,
    date: TODAY,
    windowDays: 1,
    since: daysAgo(1),
    until: daysAgo(0),
    dialect: "Gulf",
    level: "A2",
    steps: ["yesterday", "recap"],
    videos: [],
    quiz: [],
    shadow: [],
    slips: [],
    lessons: [],
    stories: [],
    chats: ["Stored chat"],
    challenge: null,
    openQuestions: [],
    counts: { videos: 0, words: 0, lookups: 0, slips: 0, lessons: 0, stories: 0, chats: 1 },
    marked: { saved: 0, lookedUp: 0 },
  };
  const { status, body, calls } = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), storedRecap: { plan, status: "completed" } }),
  );
  assertEquals(status, 200);
  assertEquals(body.chats, ["Stored chat"]);
  assertEquals(body.status, "completed");
  assertEquals(body.stored, true);
  assertEquals(readsOf(calls, "video_views").length, 0);
});

Deno.test("daily-recap still runs when the recap table is missing, rebuilding the same plan", async () => {
  const first = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), storedGuide: currentGuideRow(), recapTable: "missing" }),
  );
  assertEquals(first.status, 200);
  assertEquals(first.body.stored, false);
  const second = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), storedGuide: currentGuideRow(), recapTable: "missing" }),
  );
  // Seeded by learner and day: the quiz the plan showed is the quiz the chat is told about.
  assertEquals(second.body.quiz, first.body.quiz);
});

// ── chat ────────────────────────────────────────────────────────────────────

Deno.test("daily-recap streams an English-teaching turn grounded in the learner's notes and the step", async () => {
  const { status, text, calls } = await call(
    { action: "chat", dialect: "Gulf", ...CLOCK, step: "slips", messages: [] },
    routes({ activity: activity(daysAgo(1)), storedGuide: currentGuideRow() }),
  );
  assertEquals(status, 200);
  assertStringIncludes(text, "watched a clip.");
  const prompt = systemPromptOf(calls);
  assertStringIncludes(prompt, "learning English");
  assert(!/learn(?:ing|s)? (?:Gulf |Egyptian |Yemeni )?Arabic/i.test(prompt), "the prompt says the learner is learning Arabic");
  assert(!prompt.includes("Hikaya"));
  assertStringIncludes(prompt, "native English speaker creating content for Arabic speakers learning English");
  assertStringIncludes(prompt, "WHAT THE LEARNER DID YESTERDAY");
  assertStringIncludes(prompt, "A tired friend");
  assertStringIncludes(prompt, "Stored summary of the tired friend.");
  assertStringIncludes(prompt, "last night — البارحة (saved in");
  assertStringIncludes(prompt, "Target: I want — they produced: I am want");
  assertStringIncludes(prompt, "right English form");
  assertStringIncludes(prompt, "step 4 of 6");
  assertStringIncludes(prompt, "Fix a slip");
  assertStringIncludes(prompt, "[[STEP_DONE]]");
  // The learner is A2 here, so the tutor speaks simple English with Gulf support.
  assertStringIncludes(prompt, "short, simple English");
  // Only the cited lines travel.
  assert(!prompt.includes("TRANSCRIPT (numbered"), "the whole transcript was sent");
  // A step opens with a stand-in for the learner's message.
  const sent = messagesOf(calls).filter((m) => m.role !== "system");
  assertEquals(sent.map((m) => m.role), ["user"]);
  assertStringIncludes(sent[0].content, "Fix a slip");
});

Deno.test("daily-recap's retell step asks for the clip back in English", async () => {
  const { calls } = await call(
    { action: "chat", dialect: "Gulf", ...CLOCK, step: "retell", messages: [] },
    routes({ activity: activity(daysAgo(1)), storedGuide: currentGuideRow() }),
  );
  const prompt = systemPromptOf(calls);
  assertStringIncludes(prompt, "in their own words, in English");
  assertStringIncludes(prompt, "4. I didn't sleep well last night. — ما نمت زين البارحة");
});

Deno.test("daily-recap refuses a chat turn without a known step, before reading the day", async () => {
  const { status, calls } = await call(
    { action: "chat", dialect: "Gulf", ...CLOCK, step: "gist", messages: [] },
    routes({ activity: activity(daysAgo(1)) }),
  );
  assertEquals(status, 400);
  assertEquals(modelCalls(calls).length, 0);
  assertEquals(readsOf(calls, "video_views").length, 0);
});

// ── complete ────────────────────────────────────────────────────────────────

Deno.test("daily-recap records a finished session, keeping only what a client may say about it", async () => {
  const store = emptyStore();
  const { status, body } = await call(
    {
      action: "complete",
      dialect: "Gulf",
      ...CLOCK,
      outcome: {
        quiz: [{ english: "last night", arabic: "البارحة", correct: false, chosen: "بكرة", userId: "someone-else" }],
        shadow: [],
        stepsDone: ["yesterday", "words", "lunch"],
      },
    },
    routes({ storedRecap: { plan: {}, status: "ready" } }, store),
  );
  assertEquals(status, 200);
  assertEquals(body.stored, true);
  assertEquals(store.recapPatches.length, 1);
  const patch = store.recapPatches[0];
  assertEquals(patch.status, "completed");
  assert(typeof patch.completed_at === "string");
  assertEquals(patch.outcome, {
    quiz: [{ english: "last night", arabic: "البارحة", correct: false, chosen: "بكرة" }],
    shadow: [],
    stepsDone: ["yesterday", "words"],
  });
});

Deno.test("daily-recap says when a completion had nothing to land on", async () => {
  const { body } = await call(
    { action: "complete", dialect: "Gulf", ...CLOCK, outcome: { quiz: [], shadow: [], stepsDone: [] } },
    routes({ recapTable: "missing" }),
  );
  assertEquals(body.stored, false);
});

Deno.test("daily-recap refuses an action it does not know", async () => {
  const { status } = await call({ action: "export", dialect: "Gulf", ...CLOCK }, routes());
  assertEquals(status, 400);
});

Deno.test("daily-recap falls back to Gulf for an unknown dialect", async () => {
  const store = emptyStore();
  const { body } = await call(
    { action: "plan", dialect: "Klingon", ...CLOCK },
    routes({ activity: activity(daysAgo(1)), storedGuide: currentGuideRow() }, store),
  );
  assertEquals(body.dialect, "Gulf");
});

Deno.test("daily-recap reads the caller's identity from the token, never the body", async () => {
  const { status } = await call(
    { action: "summary", dialect: "Gulf", ...CLOCK, userId: "11111111-0000-4000-8000-000000000001" },
    routes({ activity: activity(daysAgo(1)) }),
    fixtureJwt(USER),
  );
  assertEquals(status, 200);
});

// ── review fixes: keep a finished recap finished, a null body, the daily cap ──

Deno.test("daily-recap keeps a finished recap finished when its stored plan can no longer be read", async () => {
  // An older plan version: parseStoredPlan refuses it, so the plan is rebuilt.
  const store = emptyStore();
  const { status, body } = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes(
      {
        activity: activity(daysAgo(1)),
        storedGuide: currentGuideRow(),
        storedRecap: { plan: { version: -1 }, status: "completed" },
      },
      store,
    ),
  );
  assertEquals(status, 200);
  assertEquals(body.status, "completed");
  assertEquals(store.recapUpserts, [], "no upsert: it would have reset the status");
  assertEquals(store.recapPatches.length, 1);
  assertEquals(Object.keys(store.recapPatches[0]).sort(), ["plan", "updated_at", "window_days"]);
});

Deno.test("daily-recap writes nothing when today's row could not be read", async () => {
  const store = emptyStore();
  const { status } = await call(
    { action: "plan", dialect: "Gulf", ...CLOCK },
    routes(
      {
        activity: activity(daysAgo(1)),
        storedGuide: currentGuideRow(),
        extra: {
          "/rest/v1/learner_recaps": (request) =>
            request.method === "GET" ? json({ message: "upstream timeout" }, 503) : json(null, 201),
        },
      },
      store,
    ),
  );
  assertEquals(status, 200);
  assertEquals(store.recapUpserts, []);
  assertEquals(store.recapPatches, []);
});

Deno.test("daily-recap answers a null or array body as an unknown action, not a crash", async () => {
  for (const body of [null, [1, 2]]) {
    const { status, body: answer } = await call(body, routes());
    assertEquals(status, 400, JSON.stringify(body));
    assertStringIncludes(String(answer.error), "action must be");
  }
});

Deno.test("daily-recap stops tutor turns past the plan's daily allowance", async () => {
  const { status, body } = await call(
    { action: "chat", dialect: "Gulf", ...CLOCK, step: "yesterday", messages: [] },
    routes({
      activity: activity(daysAgo(1)),
      storedGuide: currentGuideRow(),
      extra: {
        "/rest/v1/subscribers": () => json({ subscribed: true, subscription_end: null, subscription_tier: "standard" }),
        "/rest/v1/rpc/increment_usage_counter": () => json(101),
      },
    }),
  );
  assertEquals(status, 429);
  assertEquals(body.error, "daily_limit_reached");
  assertEquals(body.limit, 100);
});
