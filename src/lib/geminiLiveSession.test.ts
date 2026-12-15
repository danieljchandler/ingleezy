import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DROPPED_MESSAGE,
  GeminiLiveSession,
  LIMIT_MESSAGE,
  SETUP_TIMEOUT_MESSAGE,
  SETUP_TIMEOUT_MS,
  SOCKET_FAILED_MESSAGE,
  TOOL_FAILED_TEXT,
  TOOL_TIMEOUT_MS,
  type SessionCallbacks,
  type SessionConfig,
} from "@/lib/geminiLiveSession";
import { AUDIO_CHUNK_SAMPLES } from "@/lib/geminiLiveProtocol";
import {
  FakeSocket,
  audioChunk,
  fakeMic,
  fakePlayer,
  flush,
  goAway,
  inputText,
  interrupted,
  outputText,
  resumptionUpdate,
  setupComplete,
  toolCall,
  turnComplete,
} from "@/test/support/geminiLiveFakes";

/**
 * One Gemini Live call, driven entirely against a fake socket: no connection
 * to Google, no microphone, no speakers. What is asserted is the call's
 * behaviour, so each case reads as something the learner would notice.
 */

const WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

const CONFIG: SessionConfig = {
  token: "auth_tokens/fixture",
  wsUrl: WS,
  model: "gemini-fixture-live",
  reservationId: "res-1",
  maxSessionSeconds: 900,
};

function setup(overrides: { runTool?: (name: string, args: Record<string, unknown>) => Promise<string | null>; config?: Partial<SessionConfig>; createSocket?: (url: string) => FakeSocket } = {}) {
  const player = fakePlayer();
  const mic = fakeMic();
  const runTool = vi.fn(overrides.runTool ?? (async () => "tool text"));
  const settle = vi.fn();
  const ended = vi.fn();
  const live = vi.fn();
  const reconnecting = vi.fn();
  const turnUpdates: Array<[string, string, string]> = [];
  const turnFinals: Array<[string, string, string]> = [];
  const serverErrors: string[] = [];
  const cb: SessionCallbacks = {
    onLive: live,
    onReconnecting: reconnecting,
    onTurnUpdate: (r, id, t) => turnUpdates.push([r, id, t]),
    onTurnFinal: (r, id, t) => turnFinals.push([r, id, t]),
    onServerError: (m) => serverErrors.push(m),
    onSettle: settle,
    onEnded: ended,
  };
  const session = new GeminiLiveSession(
    { ...CONFIG, ...overrides.config },
    { createSocket: overrides.createSocket ?? ((url) => new FakeSocket(url)), player, mic, runTool },
    cb,
  );
  return { session, player, mic, runTool, settle, ended, live, reconnecting, turnUpdates, turnFinals, serverErrors };
}

/** Connect and bring the first socket to a live call. */
async function goLive(h: ReturnType<typeof setup>) {
  h.session.connect();
  const socket = FakeSocket.last;
  socket.open();
  socket.deliver(setupComplete());
  await flush();
  return socket;
}

beforeEach(() => {
  FakeSocket.reset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("connecting", () => {
  it("opens the constrained endpoint with the token and sends only a minimal setup", async () => {
    const h = setup();
    h.session.connect();
    const socket = FakeSocket.last;
    expect(socket.url).toBe(`${WS}?access_token=${encodeURIComponent("auth_tokens/fixture")}`);
    socket.open();

    // The locked config (instructions, voice, tools, transcription, modality)
    // is in the token. The setup the browser sends names the model and the
    // resumption block and has no other key, so nothing can override the lock.
    expect(socket.sent).toEqual([{ setup: { model: "models/gemini-fixture-live", sessionResumption: {} } }]);
    const setup_ = socket.sent[0].setup as Record<string, unknown>;
    for (const forbidden of ["systemInstruction", "tools", "generationConfig", "responseModalities", "speechConfig", "inputAudioTranscription", "outputAudioTranscription"]) {
      expect(setup_, forbidden).not.toHaveProperty(forbidden);
    }
    expect(h.live).not.toHaveBeenCalled(); // not live until setupComplete
  });

  it("goes live on setupComplete, and sends no audio before it", async () => {
    const h = setup();
    h.session.connect();
    const socket = FakeSocket.last;
    socket.open();
    h.session.sendAudio(new Int16Array(AUDIO_CHUNK_SAMPLES));
    expect(socket.sentOf("realtimeInput")).toHaveLength(0);

    socket.deliver(setupComplete());
    await flush();
    expect(h.live).toHaveBeenCalledTimes(1);
  });

  it("refuses an address that is not Google's before opening anything", () => {
    const h = setup({ config: { wsUrl: "wss://evil.example.com/ws" } });
    expect(() => h.session.connect()).toThrow();
    expect(FakeSocket.all).toHaveLength(0);
  });

  it("ends with an explanation when the first connection closes before the call started", async () => {
    const h = setup();
    h.session.connect();
    FakeSocket.last.open();
    FakeSocket.last.drop(1008, "token expired");
    expect(h.ended).toHaveBeenCalledWith({ reason: "failed", error: expect.stringContaining("1008") });
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 0, reservationId: "res-1" })); // releases the hold
  });
});

describe("audio out", () => {
  it("sends mic chunks as 16 kHz PCM in the documented message shape", async () => {
    const h = setup();
    const socket = await goLive(h);

    h.session.sendAudio(Int16Array.from({ length: AUDIO_CHUNK_SAMPLES }, (_, i) => i));

    const [msg] = socket.sentOf("realtimeInput") as Array<{ realtimeInput: { audio: { data: string; mimeType: string } } }>;
    expect(msg.realtimeInput.audio.mimeType).toBe("audio/pcm;rate=16000");
    expect(atob(msg.realtimeInput.audio.data)).toHaveLength(AUDIO_CHUNK_SAMPLES * 2); // 16-bit samples
  });

  it("sends nothing while muted", async () => {
    const h = setup();
    const socket = await goLive(h);
    h.session.setMuted(true);
    h.session.sendAudio(new Int16Array(AUDIO_CHUNK_SAMPLES));
    expect(socket.sentOf("realtimeInput")).toHaveLength(0);
    expect(h.mic.setMuted).toHaveBeenCalledWith(true);
  });
});

describe("the model's voice", () => {
  it("queues audio at the rate it came in", async () => {
    const h = setup();
    const socket = await goLive(h);
    socket.deliver(audioChunk([1, 2, 3]));
    await flush();
    expect(h.player.enqueue).toHaveBeenCalledTimes(1);
    const [pcm, rate] = h.player.enqueue.mock.calls[0];
    expect(Array.from(pcm as Int16Array)).toEqual([1, 2, 3]);
    expect(rate).toBe(24000);
  });

  it("stops and flushes playback the moment the server says it was interrupted", async () => {
    const h = setup();
    const socket = await goLive(h);
    socket.deliver(audioChunk([1, 2, 3]));
    socket.deliver(outputText("Well, the"));
    await flush();
    expect(h.player.flush).not.toHaveBeenCalled();

    socket.deliver(interrupted());
    await flush();

    expect(h.player.flush).toHaveBeenCalledTimes(1);
    // The cut-off sentence is closed, not left hanging as a partial turn.
    expect(h.turnFinals).toEqual([["assistant", expect.any(String), "Well, the"]]);
  });

  it("keeps frames in order when they arrive as blobs", async () => {
    const h = setup();
    h.session.connect();
    const socket = FakeSocket.last;
    socket.open();
    socket.onmessage?.({ data: new Blob([JSON.stringify(setupComplete())]) });
    socket.onmessage?.({ data: JSON.stringify(outputText("a")) });
    socket.onmessage?.({ data: JSON.stringify(outputText("b")) });
    await new Promise<void>((r) => { vi.useRealTimers(); setTimeout(r, 30); });
    expect(h.live).toHaveBeenCalledTimes(1);
    expect(h.turnUpdates.map((u) => u[2])).toEqual(["a", "ab"]);
  });
});

describe("transcripts", () => {
  it("builds turns from chunks and closes them on a speaker change and on turnComplete", async () => {
    const h = setup();
    const socket = await goLive(h);
    socket.deliver(inputText("Salam"));
    socket.deliver(inputText(" alaykum"));
    socket.deliver(outputText("Wa alaykum"));
    socket.deliver(outputText(" assalam"));
    socket.deliver(turnComplete());
    await flush();

    expect(h.turnFinals.map(([r, , t]) => [r, t])).toEqual([
      ["user", "Salam alaykum"],
      ["assistant", "Wa alaykum assalam"],
    ]);
    const ids = new Set(h.turnFinals.map(([, id]) => id));
    expect(ids.size).toBe(2);
  });
});

describe("tool calls", () => {
  it("round-trips: the call goes to the executor and the answer comes back with the same id", async () => {
    const h = setup({ runTool: async (name, args) => `ran ${name} ${JSON.stringify(args)}` });
    const socket = await goLive(h);

    socket.deliver(toolCall([{ id: "call-7", name: "lookup_word", args: { word: "قهوة" } }]));
    await flush();

    expect(h.runTool).toHaveBeenCalledWith("lookup_word", { word: "قهوة" });
    expect(socket.sentOf("toolResponse")).toEqual([
      { toolResponse: { functionResponses: [{ id: "call-7", name: "lookup_word", response: { result: 'ran lookup_word {"word":"قهوة"}' } }] } },
    ]);
  });

  it("answers a throwing tool with an error result instead of hanging the call", async () => {
    const h = setup({ runTool: async () => { throw new Error("boom"); } });
    const socket = await goLive(h);

    socket.deliver(toolCall([{ id: "c1", name: "lookup_word" }]));
    await flush();

    expect(socket.sentOf("toolResponse")).toEqual([
      { toolResponse: { functionResponses: [{ id: "c1", name: "lookup_word", response: { error: TOOL_FAILED_TEXT } }] } },
    ]);
  });

  it("answers a tool that never returns, once its time is up", async () => {
    const h = setup({ runTool: () => new Promise(() => {}) });
    const socket = await goLive(h);

    socket.deliver(toolCall([{ id: "slow", name: "lookup_word" }]));
    await flush();
    expect(socket.sentOf("toolResponse")).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(TOOL_TIMEOUT_MS + 10);
    expect(socket.sentOf("toolResponse")).toHaveLength(1);
    expect(JSON.stringify(socket.sentOf("toolResponse")[0])).toContain("slow");
  });

  it("answers parallel calls together, and drops one the server cancelled", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const h = setup({ runTool: async (name) => { await gate; return `done ${name}`; } });
    const socket = await goLive(h);

    socket.deliver(toolCall([{ id: "a", name: "one" }, { id: "b", name: "two" }]));
    await flush();
    socket.deliver({ toolCallCancellation: { ids: ["b"] } });
    await flush();
    release();
    await flush();

    const sent = socket.sentOf("toolResponse") as Array<{ toolResponse: { functionResponses: Array<{ id: string }> } }>;
    expect(sent).toHaveLength(1);
    expect(sent[0].toolResponse.functionResponses.map((r) => r.id)).toEqual(["a"]);
  });
});

describe("the connection limit", () => {
  it("resumes once on a drop, with the latest handle, then carries on", async () => {
    const h = setup();
    const first = await goLive(h);
    first.deliver(resumptionUpdate("handle-1"));
    first.deliver(resumptionUpdate("handle-2"));
    first.deliver(goAway("20s"));
    await flush();

    first.drop(1011, "going away");

    expect(h.reconnecting).toHaveBeenLastCalledWith(true);
    expect(h.player.flush).toHaveBeenCalled(); // nothing stale plays over the new connection
    expect(FakeSocket.all).toHaveLength(2);
    const second = FakeSocket.last;
    // Same token: Google's docs allow a resume on the same single-use token.
    expect(second.url).toBe(first.url);
    second.open();
    expect(second.sent).toEqual([{ setup: { model: "models/gemini-fixture-live", sessionResumption: { handle: "handle-2" } } }]);

    second.deliver(setupComplete());
    await flush();
    expect(h.reconnecting).toHaveBeenLastCalledWith(false);
    expect(h.live).toHaveBeenCalledTimes(1); // still the same call
    expect(h.ended).not.toHaveBeenCalled();

    // Audio flows again on the new connection.
    h.session.sendAudio(new Int16Array(AUDIO_CHUNK_SAMPLES));
    expect(second.sentOf("realtimeInput")).toHaveLength(1);
  });

  it("does not loop: a resume that fails ends the call, with no third connection", async () => {
    const h = setup();
    const first = await goLive(h);
    first.deliver(resumptionUpdate("handle-1"));
    await flush();
    first.drop();
    const second = FakeSocket.last;
    second.open();

    second.drop(1008, "refused"); // the resumed connection dies before setupComplete

    expect(FakeSocket.all).toHaveLength(2);
    expect(h.ended).toHaveBeenCalledWith({ reason: "dropped", error: DROPPED_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
  });

  it("ends cleanly, saying why, when there is no handle to resume with", async () => {
    const h = setup();
    const first = await goLive(h);
    first.drop();
    expect(FakeSocket.all).toHaveLength(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "dropped", error: DROPPED_MESSAGE });
  });

  it("ignores a handle the server marked not resumable", async () => {
    const h = setup();
    const first = await goLive(h);
    first.deliver(resumptionUpdate("stale", false));
    await flush();
    first.drop();
    expect(FakeSocket.all).toHaveLength(1);
    expect(h.ended).toHaveBeenCalled();
  });

  it("does not resume a connection the client closed itself", async () => {
    const h = setup();
    const first = await goLive(h);
    first.deliver(resumptionUpdate("h"));
    await flush();
    h.session.end("hangup");
    first.drop(1000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("answers a tool call from the old connection with nothing, after a resume", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const h = setup({ runTool: async () => { await gate; return "late"; } });
    const first = await goLive(h);
    first.deliver(resumptionUpdate("h"));
    first.deliver(toolCall([{ id: "old", name: "x" }]));
    await flush();
    first.drop();
    const second = FakeSocket.last;
    second.open();
    second.deliver(setupComplete());
    await flush();
    release();
    await flush();
    expect(second.sentOf("toolResponse")).toHaveLength(0);
    expect(first.sentOf("toolResponse")).toHaveLength(0);
  });
});

describe("the hard stop", () => {
  it("ends the call at max_session_seconds, once, and tells the learner", async () => {
    const h = setup({ config: { maxSessionSeconds: 60 } });
    const socket = await goLive(h);

    await vi.advanceTimersByTimeAsync(59_000);
    expect(h.ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(h.ended).toHaveBeenCalledWith({ reason: "limit", error: LIMIT_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 60, reservationId: "res-1" }));
    expect(socket.closed).not.toBeNull();
  });

  it("is measured from going live, not reset by a resume", async () => {
    const h = setup({ config: { maxSessionSeconds: 60 } });
    const first = await goLive(h);
    first.deliver(resumptionUpdate("h"));
    await flush();
    await vi.advanceTimersByTimeAsync(30_000);
    first.drop();
    const second = FakeSocket.last;
    second.open();
    second.deliver(setupComplete());
    await flush();

    await vi.advanceTimersByTimeAsync(31_000);
    expect(h.ended).toHaveBeenCalledWith({ reason: "limit", error: LIMIT_MESSAGE });
  });
});

describe("settling the call", () => {
  const exits: Array<[string, (h: ReturnType<typeof setup>, socket: FakeSocket) => void]> = [
    ["a hang-up", (h) => h.session.end("hangup")],
    ["an error", (h) => h.session.end("error", "Something broke")],
    ["the tab unmounting", (h) => h.session.end("unmount")],
    ["the page closing", (h) => h.session.end("pagehide")],
    ["a drop with no handle", (_h, socket) => socket.drop()],
  ];

  for (const [name, exit] of exits) {
    it(`reports once on ${name}, however many times it is ended afterwards`, async () => {
      const h = setup();
      const socket = await goLive(h);
      await vi.advanceTimersByTimeAsync(12_000);

      exit(h, socket);
      h.session.end("hangup");
      h.session.end("unmount");
      h.session.end("pagehide");

      expect(h.settle).toHaveBeenCalledTimes(1);
      expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 12, reservationId: "res-1" }));
      expect(h.ended).toHaveBeenCalledTimes(1);
      expect(h.mic.stop).toHaveBeenCalledTimes(1);
      expect(h.player.close).toHaveBeenCalledTimes(1);
    });
  }

  it("releases the hold for a call that never went live, reporting zero seconds", () => {
    const h = setup();
    h.session.connect();
    h.session.end("hangup");
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 0, reservationId: "res-1" }));
  });

  it("closes the open turn and the socket", async () => {
    const h = setup();
    const socket = await goLive(h);
    socket.deliver(inputText("hello"));
    await flush();
    h.session.end("hangup");
    expect(h.turnFinals).toEqual([["user", expect.any(String), "hello"]]);
    expect(socket.closed).toEqual({ code: 1000, reason: "client ended" });
  });

  it("ignores everything a closed connection says afterwards", async () => {
    const h = setup();
    const socket = await goLive(h);
    h.session.end("hangup");
    socket.deliver(outputText("ghost"));
    socket.deliver(audioChunk([1]));
    await flush();
    expect(h.turnUpdates).toHaveLength(0);
    expect(h.player.enqueue).not.toHaveBeenCalled();
  });
});

describe("server errors", () => {
  it("passes a server error to the UI without ending the call", async () => {
    const h = setup();
    const socket = await goLive(h);
    socket.deliver({ error: { message: "quota" } });
    await flush();
    expect(h.serverErrors).toEqual(["quota"]);
    expect(h.ended).not.toHaveBeenCalled();
  });
});

describe("a connection that never says setupComplete", () => {
  it("first connect: ends as failed with a clear message after the setup timeout, settling once with the hold released", async () => {
    const h = setup();
    h.session.connect();
    const socket = FakeSocket.last;
    socket.open();

    await vi.advanceTimersByTimeAsync(SETUP_TIMEOUT_MS - 1_000);
    expect(h.ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "failed", error: SETUP_TIMEOUT_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 0, reservationId: "res-1" }));
    expect(h.mic.stop).toHaveBeenCalledTimes(1);
    expect(socket.closed).not.toBeNull();
  });

  it("a resume: ends with the could-not-be-resumed message, settling once", async () => {
    const h = setup();
    const first = await goLive(h);
    first.deliver(resumptionUpdate("h"));
    await flush();
    await vi.advanceTimersByTimeAsync(5_000);
    first.drop();
    const second = FakeSocket.last;
    second.open(); // opens, then never answers

    await vi.advanceTimersByTimeAsync(SETUP_TIMEOUT_MS + 1_000);

    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "dropped", error: DROPPED_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: expect.any(Number), reservationId: "res-1" }));
    expect(second.closed).not.toBeNull();
  });

  it("is cleared by setupComplete: a live call is not ended by it", async () => {
    const h = setup();
    await goLive(h);
    await vi.advanceTimersByTimeAsync(SETUP_TIMEOUT_MS * 3);
    expect(h.ended).not.toHaveBeenCalled();
  });

  it("is cleared by end(): nothing fires after a hang-up", async () => {
    const h = setup();
    h.session.connect();
    FakeSocket.last.open();
    h.session.end("unmount");
    await vi.advanceTimersByTimeAsync(SETUP_TIMEOUT_MS * 3);
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "unmount", error: null });
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("ending while still connecting", () => {
  it("end() with the socket open settles once, with zero seconds", () => {
    const h = setup();
    h.session.connect();
    const socket = FakeSocket.last;
    socket.open();
    h.session.end("hangup");
    h.session.end("hangup");
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 0, reservationId: "res-1" }));
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(socket.closed).toEqual({ code: 1000, reason: "client ended" });
  });

  it("a first-connect close before live settles once", () => {
    const h = setup();
    h.session.connect();
    FakeSocket.last.open();
    FakeSocket.last.drop(1008, "token expired");
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledTimes(1);
  });

  it("a failed resume ends the call and settles once", async () => {
    const h = setup();
    const first = await goLive(h);
    first.deliver(resumptionUpdate("h"));
    await flush();
    await vi.advanceTimersByTimeAsync(7_000);
    first.drop();
    FakeSocket.last.open();
    FakeSocket.last.drop(1008, "refused");
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "dropped", error: DROPPED_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 7, reservationId: "res-1" }));
  });
});

describe("a close racing a frame that is still decoding", () => {
  // Blob frames decode on real I/O, so these run on real timers.
  const settleDecoding = () => new Promise<void>((r) => setTimeout(r, 40));

  it("uses the resumption handle that arrived in the frame just before the close", async () => {
    vi.useRealTimers();
    const h = setup();
    const first = await goLive(h);
    first.onmessage?.({ data: new Blob([JSON.stringify(resumptionUpdate("blob-handle"))]) });
    first.drop(1011, "going away"); // before the blob has decoded
    await settleDecoding();

    expect(FakeSocket.all).toHaveLength(2); // resumed, not ended
    const second = FakeSocket.last;
    second.open();
    expect(second.sent).toEqual([{ setup: { model: "models/gemini-fixture-live", sessionResumption: { handle: "blob-handle" } } }]);
    expect(h.ended).not.toHaveBeenCalled();
    h.session.end("hangup");
  });

  it("counts the setupComplete that arrived just before the close, so the call was live", async () => {
    vi.useRealTimers();
    const h = setup();
    h.session.connect();
    const socket = FakeSocket.last;
    socket.open();
    socket.onmessage?.({ data: new Blob([JSON.stringify(setupComplete())]) });
    socket.drop(1006);
    await settleDecoding();

    expect(h.live).toHaveBeenCalledTimes(1);
    // Live, then dropped with no handle: the drop message, not "closed before the call started".
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "dropped", error: DROPPED_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
  });

  it("a close deferred behind a frame is a no-op if the call was ended in the meantime", async () => {
    vi.useRealTimers();
    const h = setup();
    const first = await goLive(h);
    first.onmessage?.({ data: new Blob([JSON.stringify(resumptionUpdate("h"))]) });
    const onclose = first.onclose!;
    onclose({ code: 1006, reason: "" }); // queued behind the blob
    h.session.end("hangup");
    await settleDecoding();

    expect(FakeSocket.all).toHaveLength(1); // no resume after the end
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.ended).toHaveBeenCalledWith({ reason: "hangup", error: null });
    expect(h.settle).toHaveBeenCalledTimes(1);
  });
});

describe("the reported seconds", () => {
  it("never exceed max_session_seconds when the limit timer fires late", async () => {
    const h = setup({ config: { maxSessionSeconds: 60 } });
    await goLive(h);

    vi.setSystemTime(Date.now() + 600_000); // the laptop slept for ten minutes
    await vi.advanceTimersByTimeAsync(60_000);

    expect(h.ended).toHaveBeenCalledWith({ reason: "limit", error: LIMIT_MESSAGE });
    expect(h.settle).toHaveBeenCalledTimes(1);
    expect(h.settle).toHaveBeenCalledWith(expect.objectContaining({ seconds: 60, reservationId: "res-1" }));
  });
});

describe("a socket that cannot be constructed", () => {
  it("fails with a generic message that never carries the URL or the token", () => {
    const h = setup({
      createSocket: (url) => { throw new Error(`Failed to construct WebSocket for ${url}`); },
    });
    let thrown: unknown;
    try { h.session.connect(); } catch (e) { thrown = e; }
    expect((thrown as Error).message).toBe(SOCKET_FAILED_MESSAGE);
    expect((thrown as Error).message).not.toContain("fixture");
    expect(String((thrown as Error).stack)).not.toContain("fixture");
    expect((thrown as Error & { cause?: unknown }).cause).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0); // no setup timer for a socket that never existed
  });
});
