import { describe, expect, it } from "vitest";
import {
  buildGeminiTokenRequest,
  GEMINI_AUTH_TOKENS_URL,
  runGeminiLiveMint,
} from "../../supabase/functions/_shared/geminiLiveMint.ts";
import {
  engineHoldSeconds,
  GEMINI_LIVE_MAX_SESSION_SECONDS,
  pickVoiceEngine,
  resolveVoiceEngine,
  VOICE_ENGINES,
} from "../../supabase/functions/_shared/liveVoiceCore.ts";
import { LIVE_VOICE_MODEL_IDS } from "../../supabase/functions/_shared/modelRegistry.ts";

/**
 * The Gemini Live mint, with every collaborator stubbed: no network, no key
 * that is real. The key below is a marker, and the tests look for it wherever
 * it must not appear.
 */
const KEY = "AIza-test-marker-key-0000";
const NOW = new Date("2026-12-01T10:00:00.000Z");
const INSTRUCTIONS = "You are a friendly English conversation partner.";

const ok = () =>
  new Response(JSON.stringify({ name: "auth_tokens/fixture-token" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

function harness(reply: () => Response | Promise<Response> = () => ok()) {
  const events: string[] = [];
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    events.push("fetch");
    requests.push({ url, init });
    return await reply();
  }) as unknown as typeof fetch;
  return {
    events,
    requests,
    args: {
      apiKey: KEY as string | null | undefined,
      instructions: INSTRUCTIONS,
      voice: "Kore",
      holdSeconds: 1200 as number | null,
      reserve: async () => void events.push("reserve"),
      release: async () => void events.push("release"),
      now: NOW,
      fetchImpl,
    },
  };
}

describe("the key comes before anything is held", () => {
  it("reserves nothing and calls nothing without a key", async () => {
    for (const apiKey of [null, undefined, ""]) {
      const h = harness();
      expect(await runGeminiLiveMint({ ...h.args, apiKey })).toEqual({ kind: "no_key" });
      expect(h.events).toEqual([]);
    }
  });
});

describe("a metered caller: reserve first, then the token", () => {
  it("holds before it asks Google, and keeps the hold when the token comes back", async () => {
    const h = harness();
    const result = await runGeminiLiveMint(h.args);
    expect(h.events).toEqual(["reserve", "fetch"]);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.token).toBe("auth_tokens/fixture-token");
    expect(result.model).toBe(LIVE_VOICE_MODEL_IDS.GEMINI_LIVE);
  });

  it("asks for a single-use token on the documented endpoint, key in the header only", async () => {
    const h = harness();
    await runGeminiLiveMint(h.args);
    const [{ url, init }] = h.requests;
    expect(url).toBe(GEMINI_AUTH_TOKENS_URL);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    expect(String(init.body)).not.toContain(KEY);
    expect(JSON.parse(String(init.body)).uses).toBe(1);
  });

  it("locks the model, instructions, voice, both transcriptions and resumption", async () => {
    const h = harness();
    await runGeminiLiveMint(h.args);
    const body = JSON.parse(String(h.requests[0].init.body));
    const c = body.liveConnectConstraints;
    expect(c.model).toBe(`models/${LIVE_VOICE_MODEL_IDS.GEMINI_LIVE}`);
    expect(c.config.systemInstruction).toEqual({ parts: [{ text: INSTRUCTIONS }] });
    expect(c.config.speechConfig).toEqual({ voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } });
    expect(c.config.responseModalities).toEqual(["AUDIO"]);
    expect(c.config.inputAudioTranscription).toEqual({});
    expect(c.config.outputAudioTranscription).toEqual({});
    expect(c.config.sessionResumption).toEqual({});
  });

  it("declares no tools: Ingleezy's tutor has none", () => {
    const { body } = buildGeminiTokenRequest({
      instructions: INSTRUCTIONS,
      voice: "Kore",
      now: NOW,
      maxSessionSeconds: 900,
    });
    expect(body.liveConnectConstraints.config).not.toHaveProperty("tools");
  });

  it("caps the hold at 15 minutes and sets the token to match", async () => {
    expect(GEMINI_LIVE_MAX_SESSION_SECONDS).toBe(900);
    const h = harness();
    const result = await runGeminiLiveMint({ ...h.args, holdSeconds: 1200 });
    if (result.kind !== "ok") throw new Error("expected ok");
    expect(result.maxSessionSeconds).toBe(900);
    // The token ends with the 15 minutes held: no start-up window on top, so a
    // session cannot run past what was charged.
    expect(result.expireTime).toBe("2026-12-01T10:15:00Z");
    expect(result.newSessionExpireTime).toBe("2026-12-01T10:02:00Z");
  });

  it("keeps a shorter hold as it is", async () => {
    const h = harness();
    const result = await runGeminiLiveMint({ ...h.args, holdSeconds: 300 });
    if (result.kind !== "ok") throw new Error("expected ok");
    expect(result.maxSessionSeconds).toBe(300);
    expect(result.expireTime).toBe("2026-12-01T10:05:00Z");
  });

  it("never lets the token outlive the hold, and the start window never outlives the token", async () => {
    for (const hold of [30, 90, 120, 300, 900, 1200]) {
      const h = harness();
      const result = await runGeminiLiveMint({ ...h.args, holdSeconds: hold });
      if (result.kind !== "ok") throw new Error("expected ok");
      const heldUntil = NOW.getTime() + Math.min(hold, GEMINI_LIVE_MAX_SESSION_SECONDS) * 1000;
      expect(Date.parse(result.expireTime), String(hold)).toBeLessThanOrEqual(heldUntil);
      expect(Date.parse(result.newSessionExpireTime), String(hold)).toBeLessThanOrEqual(Date.parse(result.expireTime));
    }
  });

  it("caps the shared hold per engine and leaves the OpenAI engine alone", () => {
    expect(engineHoldSeconds("gemini", 1200)).toBe(900);
    expect(engineHoldSeconds("gemini", 300)).toBe(300);
    expect(engineHoldSeconds("realtime", 1200)).toBe(1200);
  });

  const failures: Array<[string, () => Response | Promise<Response>, number | null]> = [
    ["a 400", () => new Response(`bad request echoing ${KEY}`, { status: 400 }), 400],
    ["a 403", () => new Response("denied", { status: 403 }), 403],
    ["a 429", () => new Response("quota", { status: 429 }), 429],
    ["a 500", () => new Response(`boom ${KEY}`, { status: 500 }), 500],
    ["a 200 with no token", () => new Response(JSON.stringify({}), { status: 200 }), 200],
    ["a 200 that is not JSON", () => new Response("<html>", { status: 200 }), 200],
    ["a network error", () => Promise.reject(new TypeError("fetch failed")), null],
  ];
  for (const [label, reply, status] of failures) {
    it(`gives the hold back on ${label}, and returns neither the key nor Google's body`, async () => {
      const h = harness(reply);
      const result = await runGeminiLiveMint(h.args);
      expect(h.events).toEqual(["reserve", "fetch", "release"]);
      expect(result).toEqual({ kind: "failed", upstreamStatus: status });
      expect(JSON.stringify(result)).not.toContain(KEY);
    });
  }

  it("gives the hold back when Google does not answer in time", async () => {
    const events: string[] = [];
    const never = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        events.push("fetch");
        init.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError")));
      })) as unknown as typeof fetch;
    const result = await runGeminiLiveMint({
      apiKey: KEY,
      instructions: INSTRUCTIONS,
      voice: "Kore",
      holdSeconds: 600,
      reserve: async () => void events.push("reserve"),
      release: async () => void events.push("release"),
      fetchImpl: never,
      timeoutMs: 20,
    });
    expect(result).toEqual({ kind: "failed", upstreamStatus: null });
    expect(events).toEqual(["reserve", "fetch", "release"]);
  });
});

describe("a metered caller whose hold could not be written", () => {
  it("is refused without Google being asked, and nothing is released that was never held", async () => {
    const h = harness();
    const result = await runGeminiLiveMint({
      ...h.args,
      holdSeconds: 900,
      reserve: async () => {
        h.events.push("reserve");
        return false;
      },
    });
    expect(result).toEqual({ kind: "no_hold" });
    expect(h.events).toEqual(["reserve"]);
    expect(h.requests).toHaveLength(0);
  });

  it("is served when the hold was written (true, or no answer at all)", async () => {
    for (const answer of [true, undefined]) {
      const h = harness();
      const result = await runGeminiLiveMint({ ...h.args, holdSeconds: 900, reserve: async () => answer });
      expect(result.kind, String(answer)).toBe("ok");
    }
  });
});

describe("an unmetered caller", () => {
  it("is not refused for holding nothing, whatever reserve answers", async () => {
    const h = harness();
    const result = await runGeminiLiveMint({ ...h.args, holdSeconds: null, reserve: async () => false });
    expect(result.kind).toBe("ok");
    expect(h.requests).toHaveLength(1);
  });

  it("is still capped at 15 minutes and goes through the same reserve call (a no-op for an admin)", async () => {
    const h = harness();
    const result = await runGeminiLiveMint({ ...h.args, holdSeconds: null });
    if (result.kind !== "ok") throw new Error("expected ok");
    expect(result.maxSessionSeconds).toBe(900);
    expect(h.events).toEqual(["reserve", "fetch"]);
  });
});

describe("which engine serves a call", () => {
  it("lists the two engines Ingleezy runs", () => {
    expect(VOICE_ENGINES).toEqual(["realtime", "gemini"]);
  });

  it("defaults to Gemini when no OpenAI key is set, whatever VOICE_ENGINE says", () => {
    for (const raw of [undefined, null, "", "realtime", "gemini", "typo"]) {
      expect(resolveVoiceEngine(raw, false), String(raw)).toBe("gemini");
      const choice = pickVoiceEngine({ requested: undefined, defaultRaw: raw, hasOpenAiKey: false, clientApi: 2 });
      expect(choice.ok && choice.engine, String(raw)).toBe("gemini");
    }
  });

  it("keeps Realtime as the default with an OpenAI key unless VOICE_ENGINE=gemini", () => {
    for (const raw of [undefined, null, "", "realtime", "typo"]) {
      expect(resolveVoiceEngine(raw, true), String(raw)).toBe("realtime");
    }
    for (const raw of ["gemini", " GEMINI "]) expect(resolveVoiceEngine(raw, true), raw).toBe("gemini");
  });

  it("serves the engine the client names, flagged as chosen", () => {
    for (const engine of VOICE_ENGINES) {
      expect(pickVoiceEngine({ requested: engine, defaultRaw: undefined, hasOpenAiKey: true, clientApi: 2 })).toEqual({
        ok: true,
        engine,
        chosen: true,
      });
    }
  });

  it("refuses an engine it does not run", () => {
    for (const requested of ["live", "munsit", 7, "GEMINI"]) {
      expect(pickVoiceEngine({ requested, defaultRaw: undefined, hasOpenAiKey: true, clientApi: 2 }), String(requested))
        .toEqual({ ok: false, error: "unknown_engine" });
    }
  });

  it("serves a bundle that predates the Gemini client Realtime, whatever it asked", () => {
    const choice = pickVoiceEngine({ requested: "gemini", defaultRaw: undefined, hasOpenAiKey: false, clientApi: 1 });
    expect(choice).toEqual({ ok: true, engine: "realtime", chosen: false });
  });
});
