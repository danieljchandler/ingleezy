import { describe, expect, it } from "vitest";
import {
  AUDIO_CHUNK_SAMPLES,
  Chunker,
  GEMINI_INPUT_MIME_TYPE,
  PlaybackClock,
  Resampler,
  base64ToInt16,
  buildAudioMessage,
  buildContextUpdateMessage,
  buildSetupMessage,
  buildSocketUrl,
  buildToolResponseMessage,
  decideOnDrop,
  decodeServerFrame,
  decodeServerMessage,
  floatToInt16,
  int16ToBase64,
  isAllowedGeminiWsUrl,
  outputRateFromMimeType,
  parseGoAwayTimeLeft,
} from "@/lib/geminiLiveProtocol";

const WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

describe("the socket address", () => {
  it("refuses an address with any query or fragment, even a bare ? or #, so the token cannot land in a fragment", () => {
    for (const bad of [`${WS}?`, `${WS}#`, `${WS}?x=1`, `${WS}#frag`, `${WS}?#`, `${WS}#?`]) {
      expect(isAllowedGeminiWsUrl(bad), bad).toBe(false);
      expect(() => buildSocketUrl(bad, "t"), bad).toThrow();
    }
  });

  it("carries the token as access_token on the constrained endpoint", () => {
    expect(buildSocketUrl(WS, "auth_tokens/abc+/=")).toBe(`${WS}?access_token=${encodeURIComponent("auth_tokens/abc+/=")}`);
  });

  it("refuses any host that is not Google's, so the token never leaves for one", () => {
    for (const bad of [
      "wss://evil.example.com/ws",
      "ws://generativelanguage.googleapis.com/ws",
      "wss://generativelanguage.googleapis.com.evil.com/ws",
      "wss://generativelanguage.googleapis.com/ws?key=1",
      "not a url",
    ]) {
      expect(isAllowedGeminiWsUrl(bad), bad).toBe(false);
      expect(() => buildSocketUrl(bad, "t")).toThrow();
    }
  });
});

describe("client messages", () => {
  it("setup names the model and the resumption block, and nothing else", () => {
    expect(buildSetupMessage({ model: "gemini-test-live" })).toEqual({
      setup: { model: "models/gemini-test-live", sessionResumption: {} },
    });
    expect(buildSetupMessage({ model: "models/gemini-test-live", resumeHandle: "h1" })).toEqual({
      setup: { model: "models/gemini-test-live", sessionResumption: { handle: "h1" } },
    });
  });

  it("an audio message is 16 kHz PCM in the documented shape", () => {
    expect(buildAudioMessage("AAA=")).toEqual({ realtimeInput: { audio: { data: "AAA=", mimeType: "audio/pcm;rate=16000" } } });
    expect(GEMINI_INPUT_MIME_TYPE).toBe("audio/pcm;rate=16000");
  });

  it("a tool response matches by id and carries a result or an error", () => {
    expect(buildToolResponseMessage([
      { id: "c1", name: "lookup", result: "ok" },
      { id: "c2", name: "lookup", error: "That lookup failed." },
    ])).toEqual({
      toolResponse: {
        functionResponses: [
          { id: "c1", name: "lookup", response: { result: "ok" } },
          { id: "c2", name: "lookup", response: { error: "That lookup failed." } },
        ],
      },
    });
  });

  it("sends no silent-context message, because none is documented", () => {
    expect(buildContextUpdateMessage("anything")).toBeNull();
  });
});

describe("PCM", () => {
  it("round-trips through base64 as little-endian 16-bit", () => {
    const samples = Int16Array.from([0, 1, -1, 32767, -32768, 12345]);
    const b64 = int16ToBase64(samples);
    expect(Array.from(base64ToInt16(b64))).toEqual(Array.from(samples));
    // 0x0102 little-endian is the bytes 02 01.
    expect(atob(int16ToBase64(Int16Array.from([0x0102])))).toBe("\u0002\u0001");
  });

  it("clamps floats into the 16-bit range", () => {
    expect(Array.from(floatToInt16(Float32Array.from([2, -2, 0, 1, -1])))).toEqual([32767, -32768, 0, 32767, -32768]);
  });
});

describe("the resampler", () => {
  it("48 kHz in gives a third as many 16 kHz samples out, across frame boundaries", () => {
    const r = new Resampler(48000, 16000);
    const frame = new Float32Array(480).fill(0.5);
    let total = 0;
    for (let i = 0; i < 10; i++) total += r.process(frame).length;
    expect(total).toBeGreaterThanOrEqual(1598);
    expect(total).toBeLessThanOrEqual(1600);
  });

  it("keeps a ramp continuous across calls (no click at the seam)", () => {
    const whole = Float32Array.from({ length: 960 }, (_, i) => i / 960);
    const a = new Resampler(48000, 16000).process(whole);
    const r = new Resampler(48000, 16000);
    const split = [...r.process(whole.slice(0, 301)), ...r.process(whole.slice(301))];
    expect(split.length).toBe(a.length);
    expect(Array.from(split)).toEqual(Array.from(a));
  });

  it("passes 16 kHz through untouched", () => {
    const out = new Resampler(16000, 16000).process(Float32Array.from([0, 0.5, -0.5]));
    expect(Array.from(out)).toEqual(Array.from(floatToInt16(Float32Array.from([0, 0.5, -0.5]))));
  });
});

describe("the chunker", () => {
  it("emits fixed-size chunks and holds the remainder", () => {
    const c = new Chunker(4);
    expect(c.push(Int16Array.from([1, 2, 3])).length).toBe(0);
    const out = c.push(Int16Array.from([4, 5, 6, 7, 8, 9]));
    expect(out.map((x) => Array.from(x))).toEqual([[1, 2, 3, 4], [5, 6, 7, 8]]);
    expect(Array.from(c.push(Int16Array.from([10, 11, 12]))[0])).toEqual([9, 10, 11, 12]);
  });

  it("defaults to the chunk size kept in one constant", () => {
    expect(new Chunker().push(new Int16Array(AUDIO_CHUNK_SAMPLES)).length).toBe(1);
  });
});

describe("the playback clock", () => {
  it("starts each chunk where the last one ends, with no gap", () => {
    const clock = new PlaybackClock(0.05);
    expect(clock.schedule(1, 0.2)).toBeCloseTo(1.05);
    expect(clock.schedule(1.01, 0.2)).toBeCloseTo(1.25);
    expect(clock.schedule(1.02, 0.1)).toBeCloseTo(1.45);
  });

  it("restarts from now after the queue ran dry or was flushed", () => {
    const clock = new PlaybackClock(0.05);
    clock.schedule(1, 0.2);
    expect(clock.schedule(5, 0.2)).toBeCloseTo(5.05);
    clock.reset();
    expect(clock.schedule(0, 0.1)).toBeCloseTo(0.05);
  });
});

describe("decoding server messages", () => {
  it("reads setupComplete", () => {
    expect(decodeServerMessage({ setupComplete: {} })).toEqual([{ type: "setupComplete" }]);
  });

  it("reads audio, defaulting to 24 kHz and honouring a rate in the mime type", () => {
    const b64 = int16ToBase64(Int16Array.from([1, 2]));
    const msg = (mimeType?: string) => ({ serverContent: { modelTurn: { parts: [{ inlineData: { data: b64, ...(mimeType ? { mimeType } : {}) } }] } } });
    const [a] = decodeServerMessage(msg());
    expect(a).toMatchObject({ type: "audio", sampleRate: 24000 });
    expect(Array.from((a as { pcm: Int16Array }).pcm)).toEqual([1, 2]);
    expect(decodeServerMessage(msg("audio/pcm;rate=24000"))[0]).toMatchObject({ sampleRate: 24000 });
    expect(outputRateFromMimeType("audio/pcm;rate=16000")).toBe(16000);
    expect(outputRateFromMimeType(undefined)).toBe(24000);
  });

  it("drops audio that rides in the same message as an interruption", () => {
    const b64 = int16ToBase64(Int16Array.from([1]));
    const events = decodeServerMessage({ serverContent: { interrupted: true, modelTurn: { parts: [{ inlineData: { data: b64 } }] } } });
    expect(events.map((e) => e.type)).toEqual(["interrupted"]);
  });

  it("reads transcripts and turnComplete in order", () => {
    const events = decodeServerMessage({
      serverContent: { inputTranscription: { text: "hi" }, outputTranscription: { text: "hello" }, turnComplete: true },
    });
    expect(events).toEqual([
      { type: "inputTranscript", text: "hi" },
      { type: "outputTranscript", text: "hello" },
      { type: "turnComplete" },
    ]);
  });

  it("reads tool calls, skipping one that has no id (it could not be answered)", () => {
    const events = decodeServerMessage({
      toolCall: { functionCalls: [{ id: "a", name: "lookup", args: { q: 1 } }, { name: "noid" }, { id: "b", name: "x" }] },
    });
    expect(events).toEqual([{ type: "toolCall", calls: [{ id: "a", name: "lookup", args: { q: 1 } }, { id: "b", name: "x", args: {} }] }]);
    expect(decodeServerMessage({ toolCallCancellation: { ids: ["a"] } })).toEqual([{ type: "toolCallCancellation", ids: ["a"] }]);
  });

  it("reads a resumption handle, and treats an empty one as not resumable", () => {
    expect(decodeServerMessage({ sessionResumptionUpdate: { newHandle: "h", resumable: true } })).toEqual([{ type: "resumption", handle: "h", resumable: true }]);
    expect(decodeServerMessage({ sessionResumptionUpdate: { newHandle: "", resumable: false } })).toEqual([{ type: "resumption", handle: null, resumable: false }]);
  });

  it("reads goAway time left in either Duration form", () => {
    expect(parseGoAwayTimeLeft("50s")).toBe(50000);
    expect(parseGoAwayTimeLeft("1.5s")).toBe(1500);
    expect(parseGoAwayTimeLeft({ seconds: 2, nanos: 500_000_000 })).toBe(2500);
    expect(parseGoAwayTimeLeft(undefined)).toBeNull();
    expect(decodeServerMessage({ goAway: { timeLeft: "10s" } })).toEqual([{ type: "goAway", timeLeftMs: 10000 }]);
  });

  it("ignores junk", async () => {
    expect(decodeServerMessage(null)).toEqual([]);
    expect(decodeServerMessage("x")).toEqual([]);
    expect(await decodeServerFrame("not json")).toEqual([]);
    expect(await decodeServerFrame(12)).toEqual([]);
  });

  it("decodes a frame delivered as text, a Blob or an ArrayBuffer", async () => {
    const json = JSON.stringify({ setupComplete: {} });
    expect(await decodeServerFrame(json)).toEqual([{ type: "setupComplete" }]);
    expect(await decodeServerFrame(new Blob([json]))).toEqual([{ type: "setupComplete" }]);
    expect(await decodeServerFrame(new TextEncoder().encode(json).buffer)).toEqual([{ type: "setupComplete" }]);
  });
});

describe("what to do when the socket drops", () => {
  it("resumes once with the latest handle", () => {
    expect(decideOnDrop({ ready: true, wasResumeAttempt: false, handle: "h2", resumesSoFar: 0 })).toEqual({ action: "resume", handle: "h2" });
  });

  it("ends cleanly with no handle", () => {
    expect(decideOnDrop({ ready: true, wasResumeAttempt: false, handle: null, resumesSoFar: 0 })).toEqual({ action: "end", reason: "no_handle" });
  });

  it("does not retry a resume that never came up", () => {
    expect(decideOnDrop({ ready: false, wasResumeAttempt: true, handle: "h", resumesSoFar: 1 })).toEqual({ action: "end", reason: "resume_failed" });
  });

  it("caps resumes across the call", () => {
    expect(decideOnDrop({ ready: true, wasResumeAttempt: true, handle: "h", resumesSoFar: 2 })).toEqual({ action: "end", reason: "too_many_resumes" });
  });
});
