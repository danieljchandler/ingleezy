import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction } from "./harness.ts";
import { chatCompletion, geminiResponse, json, type UpstreamHandler } from "./upstreams.ts";

/**
 * English speech-to-text on Gemini when the project has no Deepgram key (W15).
 *
 * practice-sentence-coach, score-set-phrase-voice and score-shadow-attempt
 * each transcribe a learner's English take. They were written against Deepgram
 * alone and threw "DEEPGRAM_API_KEY not configured" on a Gemini-only backend.
 * These pin the same fallback deepgram-transcribe already has: no Deepgram key
 * and a Gemini key means Gemini, asked for English; a Deepgram key still wins;
 * neither key fails naming both.
 */

const USER = "00000000-0000-4000-8000-000000000001";
const PHRASE_ID = "11111111-0000-4000-8000-000000000000";
const AUDIO = btoa("fixture-audio-bytes");
const NO_DEEPGRAM = { DEEPGRAM_API_KEY: undefined };
const NO_ASR = { DEEPGRAM_API_KEY: undefined, GEMINI_API_KEY: undefined };

const geminiSaid = (text: string): UpstreamHandler => () =>
  geminiResponse(JSON.stringify({ segments: text ? [{ text, start: 0.2, end: 1.8 }] : [] }));

const deepgramSaid = (transcript: string): UpstreamHandler => () =>
  json({ results: { channels: [{ alternatives: [{ transcript }] }] } });

const coachFeedback = {
  used_target_word: true,
  understandable: true,
  verdict_ar: "واضح ومفهوم",
  natural_rewrite: "I want to go to the market",
  natural_rewrite_arabic: "أبي أروح السوق",
  alternatives: [],
  tips_ar: [],
  interference_notes: [],
};

function routes(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/subscribers": () => json({ subscribed: true, subscription_end: null }),
    "/rest/v1/user_roles": () => json(null),
    "/rest/v1/rpc/increment_usage_counter": () => json(1),
    "/rest/v1/rpc/record_learner_errors": () => json(null),
    "/rest/v1/rpc/resolve_learner_errors": () => json(null),
    "/rest/v1/learner_errors": () => json([]),
    "/rest/v1/profiles": () => json([]),
    "/rest/v1/dialect_prompts": () => json([]),
    "/rest/v1/dialect_rules": () => json([]),
    "/rest/v1/llm_usage_logs": () => json({}, 201),
    "/rest/v1/msa_violations": () => json({}, 201),
    "/rest/v1/feature_metrics": () => json({}, 201),
    "/rest/v1/user_vocabulary": () => json([]),
    "/rest/v1/word_reviews": () => json([]),
    "/rest/v1/user_concept_mastery": () => json([]),
    "/rest/v1/learner_audio": () => json({}, 201),
    "/storage/v1/": () => json({}),
    "/rest/v1/set_phrases": () =>
      json({
        phrase_english: "how are you today",
        reply_english: "I'm good, thanks!",
        accepted_variants: [],
        dialect: "Gulf",
      }),
    // The coaching model; ASR fallback must not be mistaken for it.
    "ai.gateway.lovable.dev": () => chatCompletion("", coachFeedback),
    "openrouter.ai": () => chatCompletion("", coachFeedback),
    ...extra,
  };
}

async function call(
  name: string,
  body: unknown,
  upstreams: Record<string, UpstreamHandler>,
  env: Record<string, string | undefined>,
) {
  const fn = await loadFunction(name, { upstreams, env });
  try {
    const response = await fn.handler(jsonRequest(name, body));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // The status assertion carries the failure.
    }
    // Let fire-and-forget bookkeeping writes land before routes are torn down.
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { status: response.status, body: parsed, calls: fn.calls };
  } finally {
    fn.restore();
  }
}

const CASES: Array<{ name: string; body: Record<string, unknown>; said: string; field: string }> = [
  {
    name: "practice-sentence-coach",
    body: { audioBase64: AUDIO, mimeType: "audio/webm", targetEnglish: "market", dialect: "Gulf" },
    said: "I want go to market",
    field: "transcript",
  },
  {
    name: "score-set-phrase-voice",
    body: { audioBase64: AUDIO, mimeType: "audio/webm", phraseId: PHRASE_ID },
    said: "how are you today",
    field: "transcript",
  },
  {
    name: "score-shadow-attempt",
    body: {
      audioBase64: AUDIO,
      mimeType: "audio/wav",
      referenceText: "I went to the market yesterday",
      dialect: "Gulf",
      locale: "en-US",
    },
    said: "I went to the market yesterday",
    field: "recognizedText",
  },
];

for (const c of CASES) {
  Deno.test(`${c.name} transcribes English on Gemini without a Deepgram key`, async () => {
    const { status, body, calls } = await call(
      c.name,
      c.body,
      routes({
        "generativelanguage.googleapis.com": geminiSaid(c.said),
        "api.deepgram.com": deepgramSaid("should not be called"),
      }),
      NO_DEEPGRAM,
    );

    assertEquals(status, 200, JSON.stringify(body));
    assertEquals(body[c.field], c.said);
    assert(!calls.some((x) => x.url.includes("api.deepgram.com")), "should not call Deepgram");

    const request = calls.find((x) => x.url.includes(":generateContent"));
    assert(request, "Gemini generateContent was called");
    const sent = JSON.parse(request.body ?? "{}");
    assertEquals(sent.contents[0].parts[0].inline_data.mime_type, c.body.mimeType);
    assertEquals(sent.contents[0].parts[0].inline_data.data, AUDIO);
    assertStringIncludes(sent.contents[0].parts[1].text, "The language is English");
  });

  Deno.test(`${c.name} still prefers Deepgram when its key is set`, async () => {
    const { status, body, calls } = await call(
      c.name,
      c.body,
      routes({
        "api.deepgram.com": deepgramSaid(c.said),
        "generativelanguage.googleapis.com": geminiSaid("should not be called"),
      }),
      {},
    );

    assertEquals(status, 200, JSON.stringify(body));
    assertEquals(body[c.field], c.said);
    assert(calls.some((x) => x.url.includes("api.deepgram.com")), "should call Deepgram");
    assert(!calls.some((x) => x.url.includes(":generateContent")), "should not transcribe on Gemini");
  });

  Deno.test(`${c.name} names both keys when neither is set`, async () => {
    const { status, body } = await call(c.name, c.body, routes(), NO_ASR);

    assertEquals(status, 500);
    assertStringIncludes(String(body.error), "DEEPGRAM_API_KEY or GEMINI_API_KEY");
  });

  Deno.test(`${c.name} surfaces a Gemini transcription failure`, async () => {
    const { status, body } = await call(
      c.name,
      c.body,
      routes({ "generativelanguage.googleapis.com": () => json({ error: { message: "quota" } }, 429) }),
      NO_DEEPGRAM,
    );

    assertEquals(status, 500);
    assertStringIncludes(String(body.error), "Gemini transcription 429");
  });
}

Deno.test("practice-sentence-coach treats an empty Gemini transcript as a silent clip", async () => {
  const { status, body, calls } = await call(
    "practice-sentence-coach",
    CASES[0].body,
    routes({ "generativelanguage.googleapis.com": geminiSaid("") }),
    NO_DEEPGRAM,
  );

  assertEquals(status, 200);
  assertEquals(body.empty, true);
  assert(!calls.some((x) => x.url.includes("lovable") || x.url.includes("openrouter")), "no coaching call");
});
