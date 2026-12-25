import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { englishToSpeak } from "../_shared/deepgramSpeech.ts";
import { jsonRequest, loadFunction } from "./harness.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/**
 * A project with neither an ElevenLabs nor an Azure key had no English voice:
 * every Listen button failed on the live site (2026-12-25). `deepgramSpeech.ts`
 * answers there, with the key the app already has for transcription.
 */

const NO_VOICES = { ELEVENLABS_API_KEY: undefined, AZURE_SPEECH_KEY: undefined };

const upstreams = (speak: UpstreamHandler): Record<string, UpstreamHandler> => ({
  "/auth/v1/user": () => json({ id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated" }),
  "/rest/v1/subscribers": () => json({ subscribed: true, subscription_end: null }),
  "/rest/v1/user_roles": () => json(null),
  "/rest/v1/rpc/increment_usage_counter": () => json(1),
  "/rest/v1/llm_usage_logs": () => json([], 201),
  "api.deepgram.com": speak,
});

const mp3: UpstreamHandler = () => new Response(new Uint8Array([0xff, 0xf3, 1, 2]), { headers: { "content-type": "audio/mpeg" } });

async function say(name: string, body: unknown, env: Record<string, string | undefined> = NO_VOICES, speak: UpstreamHandler = mp3, jwt?: null) {
  const fn = await loadFunction(name, { upstreams: upstreams(speak), env });
  try {
    const response = await fn.handler(jsonRequest(name, body, jwt === null ? { jwt } : {}));
    const bytes = (await response.arrayBuffer()).byteLength;
    const asked = fn.calls.find((c) => c.url.includes("api.deepgram.com"));
    return { status: response.status, type: response.headers.get("content-type"), bytes, asked };
  } finally {
    fn.restore();
  }
}

for (const [name, body] of [
  ["elevenlabs-tts", { text: "Good morning" }],
  ["azure-tts", { text: "Good morning", voice: "en-US-JennyNeural" }],
] as const) {
  Deno.test(`${name} speaks English through Deepgram when its own key is missing`, async () => {
    const { status, type, bytes, asked } = await say(name, body);
    assertEquals(status, 200);
    assertEquals(type, "audio/mpeg");
    assertEquals(bytes, 4);
    assertStringIncludes(asked?.url ?? "", "/v1/speak?model=aura-2-thalia-en&encoding=mp3");
    assertEquals(asked?.headers["authorization"], "Token fixture-deepgram");
    assertEquals(JSON.parse(asked?.body ?? "{}"), { text: "Good morning" });
  });

  Deno.test(`${name} keeps to its own voices when it has a key`, async () => {
    const { asked } = await say(name, body, {}).catch(() => ({ asked: undefined }));
    assertEquals(asked, undefined);
  });

  Deno.test(`${name} spends nothing on an anonymous caller`, async () => {
    const { status, asked } = await say(name, body, NO_VOICES, mp3, null);
    assertEquals(status, 401);
    assertEquals(asked, undefined);
  });

  Deno.test(`${name} answers an error, not audio, when Deepgram fails`, async () => {
    const { status, type } = await say(name, body, NO_VOICES, () => json({ err_msg: "no credit" }, 402));
    assertEquals(status, 500);
    assertStringIncludes(type ?? "", "application/json");
  });
}

Deno.test("the ear-training page still gets three different voices", async () => {
  const heard = new Set<string>();
  for (const voice of ["en-US-JennyNeural", "en-US-GuyNeural", "en-US-AriaNeural"]) {
    const { asked } = await say("azure-tts", { text: "ship", voice });
    heard.add(new URL(asked!.url).searchParams.get("model")!);
  }
  assertEquals(heard.size, 3);
});

Deno.test("Arabic is never sent to an English voice", async () => {
  const arabic = await say("azure-tts", { text: "مرحبا", voice: "ar-AE-HamdanNeural" });
  assertEquals(arabic.status, 503);
  assertEquals(arabic.asked, undefined);
  const mixed = await say("elevenlabs-tts", { text: "Say: I agree (أوافق) with you." });
  assertEquals(JSON.parse(mixed.asked?.body ?? "{}"), { text: "Say: I agree with you." });
  assertEquals(englishToSpeak("صباح الخير"), null);
  assert(englishToSpeak("7 cats"));
});

Deno.test("Listen episodes use Deepgram's voices, one per host, when no other voice is set up", async () => {
  const { planEnglishProvider, synthesizeLine, estimateSeconds } = await import("../_shared/listenTts.ts");
  const names = ["ELEVENLABS_API_KEY", "AZURE_SPEECH_KEY", "DEEPGRAM_API_KEY"];
  const before = names.map((n) => Deno.env.get(n));
  const realFetch = globalThis.fetch;
  const models: (string | null)[] = [];
  try {
    names.forEach((n) => Deno.env.delete(n));
    assertEquals(planEnglishProvider().provider, "azure");
    Deno.env.set("DEEPGRAM_API_KEY", "k");
    const plan = planEnglishProvider();
    assertEquals(plan.provider, "deepgram");
    globalThis.fetch = ((url: string) => {
      models.push(new URL(url).searchParams.get("model"));
      return Promise.resolve(new Response(new Uint8Array(6000)));
    }) as typeof fetch;
    const line = await synthesizeLine("Hello there", "host_a", 0, plan);
    await synthesizeLine("Hi", "host_b", 1, plan);
    assertEquals(models.length, 2);
    assert(models[0] !== models[1]);
    assertEquals(estimateSeconds(line.length, plan), 1);
    Deno.env.set("AZURE_SPEECH_KEY", "k");
    assertEquals(planEnglishProvider().provider, "azure");
  } finally {
    globalThis.fetch = realFetch;
    names.forEach((n, i) => before[i] === undefined ? Deno.env.delete(n) : Deno.env.set(n, before[i]!));
  }
});
