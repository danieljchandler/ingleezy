import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { audioFile, formRequest, jsonRequest, loadFunction, stubUpstreams } from "./harness.ts";
import { chatCompletion, geminiResponse, json, type UpstreamHandler } from "./upstreams.ts";

/**
 * Speech-to-text on Gemini when the project has no Deepgram key.
 *
 * The live backend runs on a free Gemini key alone, so every transcription
 * path died with "DEEPGRAM_API_KEY not configured" right after the audio
 * downloaded. These pin the fallback: with DEEPGRAM_API_KEY unset and
 * GEMINI_API_KEY set, deepgram-transcribe and process-english-video answer in
 * their usual shapes from Gemini; with both unset they fail naming both keys;
 * and a Deepgram key, when present, still wins.
 */

const USER = "00000000-0000-4000-8000-000000000001";
const VIDEO = "33333333-3333-4333-8333-333333333333";
const NO_DEEPGRAM = { DEEPGRAM_API_KEY: undefined };

const SEGMENTS = {
  segments: [
    { text: "Good morning, everyone.", start: 0.5, end: 2.1 },
    { text: "Let's get started.", start: 2.4, end: 4.0 },
  ],
};

const gemini = (payload: unknown): UpstreamHandler => () => geminiResponse(JSON.stringify(payload));

function deepgramRoutes(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/subscribers": () => json({ subscribed: true, subscription_end: null }),
    "/rest/v1/user_roles": () => json(null),
    "/rest/v1/rpc/increment_usage_counter": () => json(1),
    "generativelanguage.googleapis.com": gemini(SEGMENTS),
    ...extra,
  };
}

async function transcribe(
  routes: Record<string, UpstreamHandler>,
  env: Record<string, string | undefined>,
  parts: Record<string, string | File> = { audio: audioFile() },
) {
  const fn = await loadFunction("deepgram-transcribe", { upstreams: routes, env });
  try {
    const response = await fn.handler(formRequest("deepgram-transcribe", parts));
    const body = JSON.parse(await response.text()) as Record<string, unknown>;
    return { status: response.status, body, calls: fn.calls };
  } finally {
    fn.restore();
  }
}

Deno.test("deepgram-transcribe falls back to Gemini without a Deepgram key", async () => {
  const { status, body, calls } = await transcribe(deepgramRoutes(), NO_DEEPGRAM);

  assertEquals(status, 200);
  assertEquals(body.text, "Good morning, everyone. Let's get started.");
  assertEquals(body.engine, "gemini");
  const words = body.words as Array<{ text: string; start: number; end: number }>;
  assertEquals(words.length, 6);
  assertEquals(words[0].text, "Good");
  assertEquals(words[0].start, 0.5);
  assertEquals(words.at(-1)?.end, 4);
  assert(!calls.some((c) => c.url.includes("api.deepgram.com")));

  const request = calls.find((c) => c.url.includes(":generateContent"));
  assert(request, "Gemini generateContent was called");
  assertStringIncludes(request.url, "gemini-3.5-flash");
  const sent = JSON.parse(request.body ?? "{}");
  assertEquals(sent.contents[0].parts[0].inline_data.mime_type, "audio/mpeg");
  // Arabic is the default language for this function.
  assertStringIncludes(sent.contents[0].parts[1].text, "Arabic");
});

Deno.test("deepgram-transcribe passes the requested language to Gemini", async () => {
  const { calls } = await transcribe(deepgramRoutes(), NO_DEEPGRAM, {
    audio: audioFile(),
    language: "en",
  });
  const request = calls.find((c) => c.url.includes(":generateContent"));
  assertStringIncludes(JSON.parse(request?.body ?? "{}").contents[0].parts[1].text, "English");
});

Deno.test("deepgram-transcribe still prefers Deepgram when its key is set", async () => {
  const { status, body, calls } = await transcribe(
    deepgramRoutes({
      "api.deepgram.com": () =>
        json({ results: { channels: [{ alternatives: [{ transcript: "مرحبا", words: [] }] }] } }),
    }),
    {},
  );
  assertEquals(status, 200);
  assertEquals(body.text, "مرحبا");
  assert(!calls.some((c) => c.url.includes("generativelanguage")));
});

Deno.test("deepgram-transcribe names both keys when neither is set", async () => {
  const { status, body } = await transcribe(deepgramRoutes(), {
    ...NO_DEEPGRAM,
    GEMINI_API_KEY: undefined,
  });
  assertEquals(status, 500);
  assertStringIncludes(String(body.error), "DEEPGRAM_API_KEY or GEMINI_API_KEY");
});

Deno.test("deepgram-transcribe surfaces a Gemini failure", async () => {
  const { status, body } = await transcribe(
    deepgramRoutes({ "generativelanguage.googleapis.com": () => json({ error: { message: "quota" } }, 429) }),
    NO_DEEPGRAM,
  );
  assertEquals(status, 500);
  assertStringIncludes(String(body.error), "Gemini transcription 429");
});

// ── process-english-video ─────────────────────────────────────────────────

function pipelineRoutes(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  const scaffold = {
    lines: [0, 1].map((i) => ({ arabic: `عربي ${i + 1}`, fusha: `فصحى ${i + 1}`, literal: `حرفي ${i + 1}` })),
  };
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/user_roles": () => json([{ role: "admin" }]),
    "/rest/v1/discover_videos": (request) =>
      request.method === "GET"
        ? json({ id: VIDEO, source_url: "https://youtube.com/watch?v=abc", dialect: "Gulf" })
        : json({}),
    "/storage/v1/object": () => json({ error: "not found" }, 404),
    "functions/v1/download-media": () =>
      json({ audioBase64: btoa("fixture-audio"), contentType: "audio/mp4" }),
    // The scaffold goes through the chat gateways; transcription through Gemini's native API.
    "ai.gateway.lovable.dev": () => chatCompletion("", scaffold),
    "openrouter.ai": () => chatCompletion("", scaffold),
    "generativelanguage.googleapis.com/v1beta/openai": () => chatCompletion("", scaffold),
    "generativelanguage.googleapis.com/v1beta/models": gemini(SEGMENTS),
    ...extra,
  };
}

async function runPipeline(routes: Record<string, UpstreamHandler>, env: Record<string, string | undefined>) {
  const fn = await loadFunction("process-english-video", { upstreams: routes, env });
  try {
    const response = await fn.handler(jsonRequest("process-english-video", { videoId: VIDEO }));
    const body = JSON.parse(await response.text()) as Record<string, unknown>;
    await fn.background();
    const patches = fn.calls
      .filter((c) => c.url.includes("/rest/v1/discover_videos") && c.method === "PATCH")
      .map((c) => JSON.parse(c.body ?? "{}") as Record<string, unknown>);
    return { status: response.status, body, patches, calls: fn.calls };
  } finally {
    fn.restore();
  }
}

Deno.test("process-english-video transcribes with Gemini without a Deepgram key", async () => {
  const { status, body, patches, calls } = await runPipeline(pipelineRoutes(), NO_DEEPGRAM);

  assertEquals(status, 200, JSON.stringify(body));
  assertEquals(body.lines, 2);
  const done = patches.find((p) => p.transcription_status === "completed");
  const lines = done?.transcript_lines as Array<Record<string, unknown>>;
  assertEquals(lines[0].english, "Good morning, everyone.");
  assertEquals(lines[0].startMs, 500);
  assertEquals(lines[1].endMs, 4000);
  assertEquals(lines[0].arabic, "عربي 1");
  assert(!calls.some((c) => c.url.includes("api.deepgram.com")));
  const asr = calls.find((c) => c.url.includes(":generateContent"));
  assertStringIncludes(JSON.parse(asr?.body ?? "{}").contents[0].parts[1].text, "English");
});

Deno.test("process-english-video records a Gemini transcription failure on the row", async () => {
  const { status, patches } = await runPipeline(
    pipelineRoutes({
      "generativelanguage.googleapis.com/v1beta/models": () => json({ error: { message: "bad" } }, 400),
    }),
    NO_DEEPGRAM,
  );
  assertEquals(status, 500);
  const failed = patches.find((p) => p.transcription_status === "failed");
  assertStringIncludes(String(failed?.transcription_error), "Gemini transcription 400");
});

Deno.test("process-english-video fails naming both keys when neither is set", async () => {
  const { status, body } = await runPipeline(pipelineRoutes(), { ...NO_DEEPGRAM, GEMINI_API_KEY: undefined });
  assertEquals(status, 500);
  assertStringIncludes(String(body.error), "DEEPGRAM_API_KEY or GEMINI_API_KEY");
});

// ── the shared module ──────────────────────────────────────────────────────

type Mod = typeof import("../_shared/geminiTranscribe.ts");

async function withModule<T>(
  routes: Record<string, UpstreamHandler>,
  run: (mod: Mod, calls: () => Array<{ url: string; method: string; body: string | null }>) => Promise<T>,
): Promise<T> {
  const stub = stubUpstreams({ upstreams: routes });
  try {
    const mod = await import(`../_shared/geminiTranscribe.ts?t=${crypto.randomUUID()}`) as Mod;
    return await run(mod, () => stub.calls);
  } finally {
    stub.restore();
  }
}

Deno.test("geminiTranscribe uploads large media through the Files API", async () => {
  const big = new Uint8Array(15 * 1024 * 1024);
  await withModule(
    {
      "generativelanguage.googleapis.com/upload/v1beta/files": () =>
        new Response("{}", { status: 200, headers: { "x-goog-upload-url": "https://upload.fixture.test/session" } }),
      "upload.fixture.test": () =>
        json({ file: { name: "files/abc", uri: "https://generativelanguage.googleapis.com/v1beta/files/abc", state: "ACTIVE" } }),
      "generativelanguage.googleapis.com/v1beta/models": gemini(SEGMENTS),
      "generativelanguage.googleapis.com/v1beta/files/abc": () => json({}),
    },
    async (mod, calls) => {
      const result = await mod.geminiTranscribe(big, "video/mp4", "en");
      assertEquals(result.segments.length, 2);
      const gen = calls().find((c) => c.url.includes(":generateContent"));
      const part = JSON.parse(gen?.body ?? "{}").contents[0].parts[0];
      assertEquals(part.file_data.file_uri, "https://generativelanguage.googleapis.com/v1beta/files/abc");
      assertEquals(part.file_data.mime_type, "video/mp4");
    },
  );
});

Deno.test("geminiTranscribe tolerates fenced JSON and drops empty segments", async () => {
  const fenced = "```json\n" + JSON.stringify({ segments: [{ text: " Hi. ", start: 1, end: 2 }, { text: "", start: 2, end: 3 }] }) + "\n```";
  await withModule({ "generativelanguage.googleapis.com/v1beta/models": () => geminiResponse(fenced) }, async (mod) => {
    const result = await mod.geminiTranscribe(new Uint8Array([1, 2, 3]), "audio/mpeg", "en");
    assertEquals(result.segments, [{ text: "Hi.", start: 1, end: 2 }]);
    assertEquals(result.text, "Hi.");
  });
});

Deno.test("normalizeMimeType maps odd labels to ones Gemini accepts", async () => {
  await withModule({}, (mod) => {
    assertEquals(mod.normalizeMimeType("audio/webm; codecs=opus"), "audio/webm");
    assertEquals(mod.normalizeMimeType("application/octet-stream"), "audio/mp4");
    assertEquals(mod.normalizeMimeType(""), "audio/mp4");
    assertEquals(mod.normalizeMimeType("audio/mp3"), "audio/mpeg");
    assertEquals(mod.normalizeMimeType("audio/x-m4a"), "audio/mp4");
    return Promise.resolve();
  });
});
