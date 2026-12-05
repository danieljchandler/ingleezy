import { describe, expect, it } from "vitest";
import {
  AUDIO_WORKLET_UNSUPPORTED,
  buildGeminiMintBody,
  describeMintFailure,
  describeStartError,
  parseGeminiMint,
} from "@/lib/geminiLiveClientMint";
import { TranscriptAssembler } from "@/lib/geminiLiveTranscript";

const WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

const good = {
  engine: "gemini",
  value: "auth_tokens/x",
  ws_url: WS,
  model: "gemini-fixture-live",
  voice: "Kore",
  reservation_id: "res-9",
  max_session_seconds: 900,
  voice_remaining_seconds: null,
};

describe("the mint request", () => {
  it("asks for the Gemini engine, sends no offer, and nothing about the call's config", () => {
    const body = buildGeminiMintBody({ dialect: "Gulf", difficulty: "intermediate", mode: "assistant" });
    expect(body).toMatchObject({ engine: "gemini", client_api: 2, dialect: "Gulf", mode: "assistant" });
    expect(body).not.toHaveProperty("sdp");
    for (const key of ["model", "voice", "instructions", "tools", "systemInstruction"]) expect(body).not.toHaveProperty(key);
  });
});

describe("the mint answer", () => {
  it("reads the token, endpoint, model, hold and limit from the response", () => {
    expect(parseGeminiMint(good)).toEqual({
      token: "auth_tokens/x",
      wsUrl: WS,
      model: "gemini-fixture-live",
      reservationId: "res-9",
      maxSessionSeconds: 900,
      voiceRemainingSeconds: null,
    });
  });

  it("falls back to the engine's cap when no limit came back", () => {
    expect(parseGeminiMint({ ...good, max_session_seconds: undefined }).maxSessionSeconds).toBe(900);
  });

  it("refuses an answer from another engine, an incomplete one, and an endpoint that is not Google's", () => {
    expect(() => parseGeminiMint({ ...good, engine: "live" })).toThrow(/Gemini/);
    expect(() => parseGeminiMint({ engine: "gemini" })).toThrow(/incomplete/);
    expect(() => parseGeminiMint({ ...good, ws_url: "wss://evil.example.com/x" })).toThrow(/unexpected address/);
    expect(() => parseGeminiMint(null)).toThrow();
  });
});

describe("messages for the error UI", () => {
  it("says plainly that the engine is switched off on a 503 or 404 engine_unavailable", () => {
    expect(describeMintFailure(503, JSON.stringify({ error: "engine_unavailable", message: "x" }))).toMatch(/switched off/i);
    const text = describeMintFailure(404, JSON.stringify({ error: "engine_unavailable", message: "x" }));
    expect(text).toMatch(/switched off/i);
    expect(text).toMatch(/another voice engine/i);
  });

  it("surfaces the function's own message for other failures, bounded", () => {
    expect(describeMintFailure(502, JSON.stringify({ message: "Could not open a Gemini Live session." }))).toContain("Could not open a Gemini Live session.");
    expect(describeMintFailure(500, "x".repeat(2000)).length).toBeLessThan(400);
  });

  it("explains a blocked, missing or busy microphone", () => {
    const named = (name: string) => Object.assign(new Error("raw browser text"), { name });
    expect(describeStartError(named("NotAllowedError"))).toMatch(/Microphone access was blocked/);
    expect(describeStartError(named("NotFoundError"))).toMatch(/No microphone/);
    expect(describeStartError(named("NotReadableError"))).toMatch(/in use/);
    expect(describeStartError(new Error(AUDIO_WORKLET_UNSUPPORTED))).toMatch(/AudioWorklet/);
    expect(describeStartError("weird")).toBe("Failed to start voice session");
  });
});

describe("transcript turns", () => {
  function run() {
    const updates: Array<[string, string, string]> = [];
    const finals: Array<[string, string, string]> = [];
    const t = new TranscriptAssembler({
      update: (r, id, text) => updates.push([r, id, text]),
      finalize: (r, id, text) => finals.push([r, id, text]),
    });
    return { t, updates, finals };
  }

  it("grows one turn per speaker run and finalizes it when the other speaker starts", () => {
    const { t, updates, finals } = run();
    t.push("user", "hel");
    t.push("user", "lo");
    t.push("assistant", "hi");
    expect(updates.map((u) => u[2])).toEqual(["hel", "hello", "hi"]);
    expect(finals).toEqual([["user", updates[0][1], "hello"]]);
    expect(updates[2][1]).not.toBe(updates[0][1]);
  });

  it("closes the open turn on endTurn, and endTurn with nothing open is a no-op", () => {
    const { t, finals } = run();
    t.endTurn();
    t.push("assistant", "done");
    t.endTurn();
    t.endTurn();
    expect(finals).toHaveLength(1);
  });

  it("starts a new turn id after a close, and ignores empty text", () => {
    const { t, updates } = run();
    t.push("assistant", "one");
    t.endTurn();
    t.push("assistant", "two");
    t.push("assistant", "");
    expect(updates).toHaveLength(2);
    expect(updates[0][1]).not.toBe(updates[1][1]);
  });
});
