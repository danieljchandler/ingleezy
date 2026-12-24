import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGeminiLive } from "./useGeminiLive";
import {
  FakeAudioContext,
  FakeSocket,
  FakeWorkletNode,
  fakeMediaDevices,
  flush,
  inputText,
  outputText,
  resumptionUpdate,
  setupComplete,
  toolCall,
  turnComplete,
} from "@/test/support/geminiLiveFakes";

/**
 * The Gemini Live voice client, end to end through its React shell, against a
 * fake socket, a fake audio context and a fake fetch. No connection to Google
 * is ever opened: `WebSocket` is replaced before the hook runs, and the only
 * network the hook can reach is the stub below, which knows two functions.
 *
 * What matters most is the money path: whichever way a call ends, the hold the
 * mint placed is settled exactly once.
 */

const getSession = vi.fn(async () => ({ data: { session: { access_token: "admin-jwt" } } }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: () => getSession() } },
}));

const WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const TOKEN_URL = "/functions/v1/realtime-session-token";
const TOOLS_URL = "/functions/v1/assistant-tools";

const MINT = {
  engine: "gemini",
  value: "auth_tokens/fixture",
  expires_at: "2026-12-01T00:20:00Z",
  new_session_expires_at: "2026-12-01T00:02:00Z",
  ws_url: WS,
  model: "gemini-fixture-live",
  voice: "Kore",
  reservation_id: "res-42",
  max_session_seconds: 900,
  voice_limit_seconds: null,
  voice_remaining_seconds: null,
};

let mintReply: { status: number; body: unknown } = { status: 200, body: MINT };
/** When set, the mint's answer waits for it. */
let mintGate: Promise<void> | null = null;
let media = fakeMediaDevices();
const calls: Array<{ url: string; body: Record<string, unknown> | null }> = [];

const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
  calls.push({ url, body });
  if (url.includes(TOKEN_URL)) {
    if (body?.action === "report") return new Response(JSON.stringify({ ok: true, voice_remaining_seconds: 1234 }), { status: 200 });
    if (mintGate) await mintGate;
    const raw = typeof mintReply.body === "string" ? mintReply.body : JSON.stringify(mintReply.body);
    return new Response(raw, { status: mintReply.status });
  }
  if (url.includes(TOOLS_URL)) return new Response(JSON.stringify({ text: "tool answer" }), { status: 200 });
  throw new Error(`Unstubbed request to ${url}`);
});

const reports = () => calls.filter((c) => c.url.includes(TOKEN_URL) && c.body?.action === "report");
const mints = () => calls.filter((c) => c.url.includes(TOKEN_URL) && c.body?.action !== "report");

const originals = {
  AudioContext: (globalThis as Record<string, unknown>).AudioContext,
  AudioWorkletNode: (globalThis as Record<string, unknown>).AudioWorkletNode,
  WebSocket: (globalThis as Record<string, unknown>).WebSocket,
  mediaDevices: Object.getOwnPropertyDescriptor(navigator, "mediaDevices"),
};

beforeEach(() => {
  calls.length = 0;
  mintReply = { status: 200, body: MINT };
  mintGate = null;
  media = fakeMediaDevices();
  FakeSocket.reset();
  FakeAudioContext.closed = 0;
  fetchImpl.mockClear();
  getSession.mockClear();
  (globalThis as Record<string, unknown>).AudioContext = FakeAudioContext;
  (globalThis as Record<string, unknown>).AudioWorkletNode = FakeWorkletNode;
  (globalThis as Record<string, unknown>).WebSocket = FakeSocket;
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: media.getUserMedia } });
  vi.stubGlobal("fetch", fetchImpl);
});

afterEach(() => {
  vi.useRealTimers();
  (globalThis as Record<string, unknown>).AudioContext = originals.AudioContext;
  (globalThis as Record<string, unknown>).AudioWorkletNode = originals.AudioWorkletNode;
  (globalThis as Record<string, unknown>).WebSocket = originals.WebSocket;
  if (originals.mediaDevices) Object.defineProperty(navigator, "mediaDevices", originals.mediaDevices);
});

const START = { dialect: "Gulf", difficulty: "intermediate", mode: "assistant" as const };

async function startLive(result: { current: ReturnType<typeof useGeminiLive> }) {
  await act(async () => { await result.current.start(START); });
  const socket = FakeSocket.last;
  await act(async () => {
    socket.open();
    socket.deliver(setupComplete());
    await flush();
  });
  return socket;
}

describe("starting a Gemini call", () => {
  it("asks for the mic first, then mints with engine gemini and no SDP, then opens Google's socket", async () => {
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });

    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(mints()).toHaveLength(1);
    expect(mints()[0].body).toMatchObject({ engine: "gemini", client_api: 2, dialect: "Gulf", mode: "assistant" });
    expect(mints()[0].body).not.toHaveProperty("sdp");

    expect(FakeSocket.all).toHaveLength(1);
    expect(FakeSocket.last.url).toBe(`${WS}?access_token=${encodeURIComponent("auth_tokens/fixture")}`);
    expect(result.current.status).toBe("connecting");
    expect(result.current.engine).toBe("gemini");
  });

  it("sends the model the mint named, and only a setup message, never config of its own", async () => {
    const { result } = renderHook(() => useGeminiLive());
    const socket = await startLive(result);

    expect(socket.sent).toEqual([{ setup: { model: "models/gemini-fixture-live", sessionResumption: {} } }]);
    expect(result.current.status).toBe("live");
  });

  it("shows a transcript line from the model and from the learner", async () => {
    const { result } = renderHook(() => useGeminiLive());
    const socket = await startLive(result);

    await act(async () => {
      socket.deliver(inputText("مرحبا"));
      socket.deliver(outputText("أهلا"));
      socket.deliver(turnComplete());
      await flush();
    });

    expect(result.current.turns.map((t) => [t.role, t.text, t.partial])).toEqual([
      ["user", "مرحبا", false],
      ["assistant", "أهلا", false],
    ]);
  });

  it("never talks to OpenAI or any host but our own functions and Google's socket", async () => {
    const { result } = renderHook(() => useGeminiLive());
    await startLive(result);
    await act(async () => { result.current.stop(); });

    expect(calls.every((c) => c.url.includes("/functions/v1/"))).toBe(true);
    expect(calls.some((c) => c.url.includes("openai.com"))).toBe(false);
  });

  it("answers a stray tool call with a failure and calls nothing (Ingleezy's tutor has no tools)", async () => {
    const { result } = renderHook(() => useGeminiLive());
    const socket = await startLive(result);

    await act(async () => {
      socket.deliver(toolCall([{ id: "t1", name: "lookup_word", args: { word: "x" } }]));
      await flush();
    });

    expect(calls.some((c) => c.url.includes(TOOLS_URL))).toBe(false);
    expect(socket.sentOf("toolResponse")).toEqual([
      { toolResponse: { functionResponses: [{ id: "t1", name: "lookup_word", response: { result: "That lookup failed." } }] } },
    ]);
  });

  it("flags a practice call's Arabic reply as drift, and leaves the assistant's alone", async () => {
    const onDialectDrift = vi.fn();
    const { result } = renderHook(() => useGeminiLive({ onDialectDrift }));
    await act(async () => { await result.current.start({ ...START, mode: "practice" }); });
    const socket = FakeSocket.last;
    await act(async () => {
      socket.open();
      socket.deliver(setupComplete());
      socket.deliver(outputText("مرحبا, how are you?"));
      socket.deliver(turnComplete());
      await flush();
    });

    expect(onDialectDrift).toHaveBeenCalledWith(["مرحبا"]);
    expect(result.current.turns.at(-1)?.hasDialectDrift).toBe(true);
  });
});

describe("start failures show a clear message and cost nothing", () => {
  it("microphone denied: says so, and never mints", async () => {
    media = fakeMediaDevices({ reject: Object.assign(new Error("Permission denied"), { name: "NotAllowedError" }) });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: media.getUserMedia } });
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/Microphone access was blocked/);
    expect(mints()).toHaveLength(0);
    expect(reports()).toHaveLength(0); // no hold was ever placed
    expect(FakeSocket.all).toHaveLength(0);
  });

  it("no AudioWorklet: says so, never asks for the mic, never mints", async () => {
    (globalThis as Record<string, unknown>).AudioWorkletNode = undefined;
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/AudioWorklet/);
    expect(media.getUserMedia).not.toHaveBeenCalled();
    expect(mints()).toHaveLength(0);
  });

  it("404 engine_unavailable: says the engine is switched off, and lets the mic go", async () => {
    mintReply = { status: 404, body: { error: "engine_unavailable", message: "off", engine: "gemini" } };
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/switched off/i);
    expect(media.tracks[0].stop).toHaveBeenCalled();
    expect(FakeSocket.all).toHaveLength(0);
    expect(reports()).toHaveLength(0); // the server released its own hold on a refusal
  });

  it("an answer that points the token at another host is refused before any socket opens", async () => {
    mintReply = { status: 200, body: { ...MINT, ws_url: "wss://evil.example.com/ws" } };
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });

    expect(result.current.status).toBe("error");
    expect(FakeSocket.all).toHaveLength(0);
    expect(media.tracks[0].stop).toHaveBeenCalled();
    // The server had already held minutes for it: they are given back.
    expect(reports()).toHaveLength(1);
    expect(reports()[0].body).toMatchObject({ seconds: 0, reservation_id: "res-42", engine: "gemini" });
  });
});

describe("the settle report fires exactly once", () => {
  const expectOneReport = (seconds?: number) => {
    expect(reports()).toHaveLength(1);
    expect(reports()[0].body).toMatchObject({
      action: "report",
      mode: "assistant",
      engine: "gemini",
      reservation_id: "res-42",
      ...(seconds === undefined ? {} : { seconds }),
    });
  };

  it("on hang-up, even if hang-up is pressed twice", async () => {
    const { result } = renderHook(() => useGeminiLive());
    await startLive(result);
    await act(async () => { result.current.stop(); result.current.stop(); });
    await flush();
    expectOneReport();
    expect(result.current.status).toBe("idle");
    expect(media.tracks[0].stop).toHaveBeenCalled();
    expect(FakeAudioContext.closed).toBeGreaterThan(0);
  });

  it("on an error that ends the call, and says why", async () => {
    const { result } = renderHook(() => useGeminiLive());
    const socket = await startLive(result);
    await act(async () => { socket.drop(1011, "internal"); await flush(); }); // no resume handle yet

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/could not be resumed/);
    expectOneReport();
  });

  it("on unmount", async () => {
    const { result, unmount } = renderHook(() => useGeminiLive());
    await startLive(result);
    unmount();
    await flush();
    expectOneReport();
  });

  it("on the page closing, and not again when React then unmounts", async () => {
    const { result, unmount } = renderHook(() => useGeminiLive());
    await startLive(result);
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    unmount();
    await flush();
    expectOneReport();
  });

  it("at max_session_seconds", async () => {
    mintReply = { status: 200, body: { ...MINT, max_session_seconds: 90 } };
    const { result } = renderHook(() => useGeminiLive());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    await act(async () => { await result.current.start(START); });
    const socket = FakeSocket.last;
    await act(async () => { socket.open(); socket.deliver(setupComplete()); await flush(); });

    await act(async () => { await vi.advanceTimersByTimeAsync(91_000); });
    vi.useRealTimers();
    await flush();

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/time limit/);
    expectOneReport(90);
  });

  it("with zero seconds for a call that was ended before it ever went live, so the hold is released", async () => {
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });
    await act(async () => { result.current.stop(); });
    await flush();
    expectOneReport(0);
  });

  it("and the fresh balance from the answer reaches the UI", async () => {
    const { result } = renderHook(() => useGeminiLive());
    await startLive(result);
    await act(async () => { result.current.stop(); await flush(); });
    expect(result.current.remainingSeconds).toBe(1234);
  });
});

describe("a dropped connection", () => {
  it("resumes once and the call carries on, with the report still to come once", async () => {
    const { result } = renderHook(() => useGeminiLive());
    const first = await startLive(result);
    await act(async () => { first.deliver(resumptionUpdate("h1")); await flush(); });

    await act(async () => { first.drop(); await flush(); });
    expect(result.current.interrupted).toBe(true);
    expect(result.current.status).toBe("live");
    expect(FakeSocket.all).toHaveLength(2);

    const second = FakeSocket.last;
    await act(async () => { second.open(); second.deliver(setupComplete()); await flush(); });
    expect(result.current.interrupted).toBe(false);
    expect(second.sent[0]).toEqual({ setup: { model: "models/gemini-fixture-live", sessionResumption: { handle: "h1" } } });
    expect(reports()).toHaveLength(0);

    await act(async () => { result.current.stop(); await flush(); });
    expect(reports()).toHaveLength(1);
  });
});

describe("stopping while the call is still connecting", () => {
  /** Hold the mint's answer until the test lets it go. */
  function gateMint() {
    let release!: () => void;
    mintGate = new Promise<void>((r) => { release = r; });
    return release;
  }

  async function startPending(result: { current: ReturnType<typeof useGeminiLive> }) {
    let started!: Promise<void>;
    await act(async () => {
      started = result.current.start(START);
      await flush();
    });
    expect(mints()).toHaveLength(1); // the request is out, unanswered
    return { started }; // boxed: an async function would otherwise wait for the start itself
  }

  it("goes idle at once, releases a late-minted hold exactly once, and a new start works", async () => {
    const release = gateMint();
    const { result } = renderHook(() => useGeminiLive());
    const { started } = await startPending(result);
    expect(result.current.status).toBe("connecting");

    act(() => { result.current.stop(); });
    expect(result.current.status).toBe("idle");
    expect(reports()).toHaveLength(0); // nothing to give back until the mint answers

    await act(async () => { release(); await started; await flush(); });
    expect(FakeSocket.all).toHaveLength(0); // never went live behind the learner's back
    expect(reports()).toHaveLength(1);
    expect(reports()[0].body).toMatchObject({ seconds: 0, reservation_id: "res-42", engine: "gemini" });
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBeNull();
    expect(media.tracks[0].stop).toHaveBeenCalled();

    // A new start is not ignored.
    mintGate = null;
    await act(async () => { await result.current.start(START); });
    expect(result.current.status).toBe("connecting");
    expect(FakeSocket.all).toHaveLength(1);
    expect(mints()).toHaveLength(2);
  });

  it("a restart begun before the abandoned mint answers is not disturbed when it does", async () => {
    const release = gateMint();
    const { result } = renderHook(() => useGeminiLive());
    const { started: first } = await startPending(result);
    act(() => { result.current.stop(); });

    mintGate = null; // the second start's mint answers at once
    await act(async () => { await result.current.start(START); });
    expect(result.current.status).toBe("connecting");
    expect(FakeSocket.all).toHaveLength(1);

    await act(async () => { release(); await first; await flush(); });
    expect(result.current.status).toBe("connecting"); // the old start did not touch it
    expect(reports()).toHaveLength(1); // only the abandoned mint's hold came back
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("swallows a late mint failure silently: no error status, no message", async () => {
    mintReply = { status: 500, body: { error: "boom" } };
    const release = gateMint();
    const { result } = renderHook(() => useGeminiLive());
    const { started } = await startPending(result);
    act(() => { result.current.stop(); });

    await act(async () => { release(); await started; await flush(); });
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBeNull();
    expect(reports()).toHaveLength(0);
  });

  it("swallows a late microphone failure silently", async () => {
    media = fakeMediaDevices({ reject: Object.assign(new Error("Permission denied"), { name: "NotAllowedError" }) });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: media.getUserMedia } });
    const { result } = renderHook(() => useGeminiLive());
    let started!: Promise<void>;
    await act(async () => {
      started = result.current.start(START);
      result.current.stop(); // before the mic's refusal has been delivered
      await started;
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBeNull();
    expect(mints()).toHaveLength(0);
  });
});

describe("a mint answer that cannot be used", () => {
  it("a 200 that is not JSON: an error message, the mic released, nothing to give back", async () => {
    mintReply = { status: 200, body: "<html>gateway</html>" };
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { await result.current.start(START); });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/did not start a Gemini Live call/);
    expect(FakeSocket.all).toHaveLength(0);
    expect(media.tracks[0].stop).toHaveBeenCalled();
    expect(reports()).toHaveLength(0); // no reservation id was readable, so there is no hold to name
  });
});

describe("the page closing during the mint", () => {
  it("does nothing yet (no session to end); the server's hold expiry is the backstop", async () => {
    // KNOWN LIMIT, deliberately not "fixed" client-side: pagehide finds no
    // session while the mint is in flight, so no report can be sent for a hold
    // the browser has not yet been told about. The server's reservation expiry
    // returns those minutes. This pins what the code does so a change is noticed.
    const release = (() => {
      let r!: () => void;
      mintGate = new Promise<void>((res) => { r = res; });
      return r;
    })();
    const { result } = renderHook(() => useGeminiLive());
    await act(async () => { void result.current.start(START); await flush(); });
    expect(mints()).toHaveLength(1);

    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(reports()).toHaveLength(0);
    expect(FakeSocket.all).toHaveLength(0);
    release();
  });
});

describe("a socket that cannot be constructed", () => {
  it("shows a generic message and logs nothing that carries the URL or the token", async () => {
    const TOKEN = MINT.value;
    class ThrowingSocket {
      constructor(url: string) {
        throw new Error(`Failed to construct 'WebSocket': The URL '${url}' is invalid.`);
      }
    }
    (globalThis as Record<string, unknown>).WebSocket = ThrowingSocket;
    const spies = (["error", "warn", "log", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    try {
      const { result } = renderHook(() => useGeminiLive());
      await act(async () => { await result.current.start(START); });

      expect(result.current.status).toBe("error");
      expect(result.current.error).toBeTruthy();
      const bad = (text: string) => text.includes(TOKEN) || text.includes(encodeURIComponent(TOKEN)) || text.includes("access_token");
      expect(bad(result.current.error ?? "")).toBe(false);

      const logged = spies.flatMap((s) => s.mock.calls).flat().map((a) =>
        a instanceof Error ? `${a.name} ${a.message} ${a.stack ?? ""} ${String((a as Error & { cause?: unknown }).cause ?? "")}` : String(a),
      );
      expect(logged.some(bad)).toBe(false);
      expect(reports()).toHaveLength(1); // and the hold still comes back, once
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});
