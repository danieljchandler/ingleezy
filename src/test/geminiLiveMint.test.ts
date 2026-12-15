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

  it("locks the model, instructions, voice, both transcriptions and resumption in the wire shape", async () => {
    const h = harness();
    await runGeminiLiveMint(h.args);
    const body = JSON.parse(String(h.requests[0].init.body));
    // The REST field is bidiGenerateContentSetup; `liveConnectConstraints` is
    // the SDK's name and Google answers it with 400 (probed 2026-12-05).
    expect(body).not.toHaveProperty("liveConnectConstraints");
    // No fieldMask: every field in the setup is locked.
    expect(body).not.toHaveProperty("fieldMask");
    const c = body.bidiGenerateContentSetup;
    expect(c.model).toBe(`models/${LIVE_VOICE_MODEL_IDS.GEMINI_LIVE}`);
    expect(c.systemInstruction).toEqual({ parts: [{ text: INSTRUCTIONS }] });
    expect(c.generationConfig.speechConfig).toEqual({ voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } });
    expect(c.generationConfig.responseModalities).toEqual(["AUDIO"]);
    expect(c.inputAudioTranscription).toEqual({});
    expect(c.outputAudioTranscription).toEqual({});
    expect(c.sessionResumption).toEqual({});
  });

  it("mints for an overridden model id, and falls back on a malformed one", async () => {
    for (const [override, expected] of [
      ["gemini-4-live", "gemini-4-live"],
      ["models/gemini-4-live", "gemini-4-live"],
      [" gemini-4-live ", "gemini-4-live"],
      ["", LIVE_VOICE_MODEL_IDS.GEMINI_LIVE],
      [undefined, LIVE_VOICE_MODEL_IDS.GEMINI_LIVE],
      ["../../evil?x=1", LIVE_VOICE_MODEL_IDS.GEMINI_LIVE],
    ] as Array<[string | undefined, string]>) {
      const h = harness();
      const result = await runGeminiLiveMint({ ...h.args, model: override });
      const body = JSON.parse(String(h.requests[0].init.body));
      expect(body.bidiGenerateContentSetup.model, String(override)).toBe(`models/${expected}`);
      expect(result.kind === "ok" && result.model, String(override)).toBe(expected);
    }
  });

  it("declares no tools: Ingleezy's tutor has none", () => {
    const { body } = buildGeminiTokenRequest({
      instructions: INSTRUCTIONS,
      voice: "Kore",
      now: NOW,
      maxSessionSeconds: 900,
    });
    expect(body.bidiGenerateContentSetup).not.toHaveProperty("tools");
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

describe("the hold is given back exactly once, whatever fails", () => {
  it("releases once when reserve throws after its write may have landed, and never asks Google", async () => {
    const h = harness();
    const result = await runGeminiLiveMint({
      ...h.args,
      reserve: async () => {
        h.events.push("reserve");
        throw new Error("getMonthUsedSeconds failed");
      },
    });
    expect(result).toEqual({ kind: "failed", upstreamStatus: null });
    expect(h.events).toEqual(["reserve", "release"]);
    expect(h.requests).toHaveLength(0);
  });

  it("calls a rejecting release once, and still answers failed instead of throwing", async () => {
    const h = harness(() => new Response("nope", { status: 500 }));
    const result = await runGeminiLiveMint({
      ...h.args,
      release: async () => {
        h.events.push("release");
        throw new Error("delete failed");
      },
    });
    expect(result).toEqual({ kind: "failed", upstreamStatus: 500 });
    expect(h.events).toEqual(["reserve", "fetch", "release"]);
  });

  it("calls a rejecting release once when reserve throws too", async () => {
    const h = harness();
    const result = await runGeminiLiveMint({
      ...h.args,
      reserve: async () => { throw new Error("boom"); },
      release: async () => {
        h.events.push("release");
        throw new Error("delete failed");
      },
    });
    expect(result).toEqual({ kind: "failed", upstreamStatus: null });
    expect(h.events).toEqual(["release"]);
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
  const learner = { isAdmin: false, clientApi: 2 };

  it("lists the two engines Ingleezy runs", () => {
    expect(VOICE_ENGINES).toEqual(["realtime", "gemini"]);
  });

  it("defaults to Gemini when no OpenAI key is set, whatever VOICE_ENGINE says", () => {
    for (const raw of [undefined, null, "", "realtime", "gemini", "typo"]) {
      expect(resolveVoiceEngine(raw, false), String(raw)).toBe("gemini");
      const choice = pickVoiceEngine({ ...learner, requested: undefined, defaultRaw: raw, hasOpenAiKey: false });
      expect(choice.ok && choice.engine, String(raw)).toBe("gemini");
    }
  });

  it("keeps Realtime as the default with an OpenAI key unless VOICE_ENGINE=gemini", () => {
    for (const raw of [undefined, null, "", "realtime", "typo"]) {
      expect(resolveVoiceEngine(raw, true), String(raw)).toBe("realtime");
    }
    for (const raw of ["gemini", " GEMINI "]) expect(resolveVoiceEngine(raw, true), raw).toBe("gemini");
  });

  it("serves a learner the default, whether or not they name it", () => {
    for (const requested of [undefined, null, "gemini"]) {
      expect(pickVoiceEngine({ ...learner, requested, defaultRaw: "gemini", hasOpenAiKey: true }), String(requested))
        .toEqual({ ok: true, engine: "gemini", chosen: false });
    }
  });

  it("refuses a learner the non-default engine instead of serving one their client cannot speak", () => {
    expect(pickVoiceEngine({ ...learner, requested: "realtime", defaultRaw: "gemini", hasOpenAiKey: true }))
      .toEqual({ ok: false, error: "engine_not_allowed" });
    expect(pickVoiceEngine({ ...learner, requested: "gemini", defaultRaw: undefined, hasOpenAiKey: true }))
      .toEqual({ ok: false, error: "engine_not_allowed" });
  });

  it("lets an admin name either engine, flagged as chosen when it is not the default", () => {
    expect(pickVoiceEngine({ isAdmin: true, clientApi: 2, requested: "gemini", defaultRaw: undefined, hasOpenAiKey: true }))
      .toEqual({ ok: true, engine: "gemini", chosen: true });
    expect(pickVoiceEngine({ isAdmin: true, clientApi: 2, requested: "realtime", defaultRaw: undefined, hasOpenAiKey: true }))
      .toEqual({ ok: true, engine: "realtime", chosen: false });
  });

  it("refuses an engine it does not run, admin or not", () => {
    for (const isAdmin of [false, true]) {
      for (const requested of ["live", "munsit", 7, "GEMINI"]) {
        expect(pickVoiceEngine({ isAdmin, clientApi: 2, requested, defaultRaw: undefined, hasOpenAiKey: true }), String(requested))
          .toEqual({ ok: false, error: "unknown_engine" });
      }
    }
  });

  it("serves a bundle that predates the Gemini client Realtime, whatever it asked", () => {
    const choice = pickVoiceEngine({ isAdmin: true, clientApi: 1, requested: "gemini", defaultRaw: undefined, hasOpenAiKey: false });
    expect(choice).toEqual({ ok: true, engine: "realtime", chosen: false });
  });
});
