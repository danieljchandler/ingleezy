import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction } from "./harness.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/**
 * The caller-supplied URLs that reach an outbound request:
 * `deepgram-transcribe`, `fanar-transcribe`, `soniox-transcribe` (an audio URL).
 *
 * The transcribers fetch audio the browser names, so they accept only this
 * project's own storage and read it under a byte cap. A refusal must happen
 * before anything is fetched.
 */

const USER = "00000000-0000-4000-8000-000000000001";
const OWN = "https://e2e.supabase.co/storage/v1/object/public/tutor-audio-clips/u/clip.mp3";

function caller(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/subscribers": () => json({ subscribed: true, subscription_end: null }),
    "/rest/v1/user_roles": () => json(null),
    "/rest/v1/rpc/increment_usage_counter": () => json(1),
    "/rest/v1/fanar_usage": () => new Response(null, { status: 200, headers: { "content-range": "0-0/0" } }),
    ...extra,
  };
}

async function run(name: string, request: Request, upstreams: Record<string, UpstreamHandler>) {
  const fn = await loadFunction(name, { upstreams });
  try {
    const response = await fn.handler(request);
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch { /* status carries it */ }
    return { status: response.status, body, text, calls: fn.calls.map((c) => c.url) };
  } finally {
    fn.restore();
  }
}

const NOT_OURS = [
  "http://169.254.169.254/latest/meta-data/",
  "https://169.254.169.254/latest/meta-data/",
  "https://evil.example/clip.mp3",
  "https://e2e.supabase.co.evil.example/storage/v1/object/public/a/clip.mp3",
  "https://e2e.supabase.co/rest/v1/profiles",
  "http://e2e.supabase.co/storage/v1/object/public/a/clip.mp3",
];

for (const name of ["deepgram-transcribe", "fanar-transcribe", "soniox-transcribe"]) {
  Deno.test(`${name} refuses an audioUrl outside this app's storage before fetching it`, async () => {
    for (const audioUrl of NOT_OURS) {
      const { status, calls } = await run(name, jsonRequest(name, { audioUrl }), caller());
      assertEquals(status, 400, audioUrl);
      assert(!calls.some((u) => u === audioUrl), `${audioUrl} must not be fetched`);
    }
  });
}

Deno.test("deepgram-transcribe refuses a stored file over the byte cap with 413", async () => {
  const { status, calls } = await run(
    "deepgram-transcribe",
    jsonRequest("deepgram-transcribe", { audioUrl: OWN }),
    caller({
      "/storage/v1/object/public/tutor-audio-clips/u/clip.mp3": () =>
        new Response("x", { status: 200, headers: { "content-length": String(500 * 1024 * 1024) } }),
    }),
  );
  assertEquals(status, 413);
  assert(!calls.some((u) => u.includes("api.deepgram.com")));
});

Deno.test("fanar-transcribe refuses a stored file over the byte cap with 413", async () => {
  const { status, calls } = await run(
    "fanar-transcribe",
    jsonRequest("fanar-transcribe", { audioUrl: OWN }),
    caller({
      "/storage/v1/object/public/tutor-audio-clips/u/clip.mp3": () =>
        new Response("x", { status: 200, headers: { "content-length": String(500 * 1024 * 1024) } }),
    }),
  );
  assertEquals(status, 413);
  assert(!calls.some((u) => u.includes("api.fanar.qa")));
});

Deno.test("fanar-transcribe does not echo a storage failure's status", async () => {
  const { status, text } = await run(
    "fanar-transcribe",
    jsonRequest("fanar-transcribe", { audioUrl: OWN }),
    caller({
      "/storage/v1/object/public/tutor-audio-clips/u/clip.mp3": () => new Response("denied", { status: 403 }),
    }),
  );
  assertEquals(status, 502);
  assert(!text.includes("403"));
});

Deno.test("soniox-transcribe refuses a file whose size is over the cap", async () => {
  const { status, calls } = await run(
    "soniox-transcribe",
    jsonRequest("soniox-transcribe", { audioUrl: OWN }),
    caller({
      "/storage/v1/object/public/tutor-audio-clips/u/clip.mp3": () =>
        new Response(null, { status: 200, headers: { "content-length": String(500 * 1024 * 1024) } }),
    }),
  );
  assertEquals(status, 413);
  assert(!calls.some((u) => u.includes("api.soniox.com")));
});

Deno.test("soniox-transcribe deletes the job when polling times out", async () => {
  // Drive the poll loop past its limit by faking the clock.
  const realNow = Date.now;
  let t = realNow();
  const realSetTimeout = globalThis.setTimeout;
  Date.now = () => (t += 3 * 60 * 1000);
  // Skip the 2s poll sleep.
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
  try {
    const { body, calls } = await run(
      "soniox-transcribe",
      jsonRequest("soniox-transcribe", { audioUrl: OWN }),
      caller({
        "/storage/v1/object/public/tutor-audio-clips/u/clip.mp3": () =>
          new Response(null, { status: 200, headers: { "content-length": "10" } }),
        "api.soniox.com/v1/transcriptions": () => json({ id: "tr-1", status: "queued" }),
      }),
    );
    assertEquals(body.sonioxUsed, false);
    assert(calls.some((u) => u.endsWith("/v1/transcriptions/tr-1")), "expected the stuck job to be deleted");
  } finally {
    Date.now = realNow;
    globalThis.setTimeout = realSetTimeout;
  }
});
