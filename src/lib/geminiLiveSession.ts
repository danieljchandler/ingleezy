// geminiLiveSession — one Gemini Live call, framework-free. Owns the socket, the
// state machine (connecting, live, reconnecting, ended), barge-in, tool calls,
// the resume-on-drop decision, the hard time limit and the once-only settle.
// The React hook is a thin shell over this; audio and the socket are injected,
// so tests drive it with fakes and no network, mic or speakers.
//
// Exit paths all funnel into `end()`, which is idempotent: hang-up, error,
// unmount, tab close, the time limit and a failed resume each end the call once
// and fire `onSettle` once, with the live seconds and the hold to release.

import {
  buildAudioMessage,
  buildSetupMessage,
  buildSocketUrl,
  buildToolResponseMessage,
  decideOnDrop,
  decodeServerFrame,
  int16ToBase64,
  type FunctionResponseInput,
  type GeminiServerEvent,
  type ToolCallRequest,
} from "@/lib/geminiLiveProtocol";
import { TranscriptAssembler, type TurnRole } from "@/lib/geminiLiveTranscript";

/** The slice of WebSocket the session uses. */
export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export const SOCKET_OPEN = 1;

/** A tool that has not answered in this long is answered with an error, so the model is never left waiting. */
export const TOOL_TIMEOUT_MS = 15_000;

/** A socket that has not answered with setupComplete in this long is given up on, so the call never sits in "connecting" with the mic open and the minutes held. */
export const SETUP_TIMEOUT_MS = 15_000;

export const SETUP_TIMEOUT_MESSAGE = "Gemini Live did not answer in time. Start a new call to try again.";
/** Shown when the socket cannot even be constructed. Deliberately generic: the URL carries the token, and a constructor error can quote it. */
export const SOCKET_FAILED_MESSAGE = "Could not open the voice connection. Check your network, then start a new call.";

export const LIMIT_MESSAGE = "This call reached its time limit. Start a new call to carry on.";
export const DROPPED_MESSAGE = "The voice connection dropped and could not be resumed. Start a new call to carry on.";
export const TOOL_FAILED_TEXT = "That lookup failed.";

export type EndReason = "hangup" | "error" | "limit" | "unmount" | "pagehide" | "dropped" | "failed";

export interface SettleReport {
  /** Seconds from the server's setupComplete to the end; 0 for a call that never went live. */
  seconds: number;
  reservationId: string | null;
  /** How the call ended: a `pagehide` settle must leave synchronously, so it cannot wait for a fresh token. */
  reason: EndReason;
}

export interface SessionCallbacks {
  /** The first setupComplete: the call is up. */
  onLive(): void;
  /** True while a dropped connection is being resumed (or while it is down), false once back. */
  onReconnecting(reconnecting: boolean): void;
  onTurnUpdate(role: TurnRole, id: string, text: string): void;
  onTurnFinal(role: TurnRole, id: string, text: string): void;
  /** A non-fatal message from the server. */
  onServerError(message: string): void;
  /** Fired exactly once, whichever way the call ends. */
  onSettle(report: SettleReport): void;
  /** Fired exactly once, after settle. `error` is set when the learner is owed an explanation. */
  onEnded(info: { reason: EndReason; error: string | null }): void;
}

export interface SessionDeps {
  createSocket(url: string): SocketLike;
  player: { enqueue(pcm: Int16Array, sampleRate: number): void; flush(): void; close(): void };
  mic: { setMuted(muted: boolean): void; stop(): void };
  /** Runs a tool and returns the text for the model; throws if it cannot. */
  runTool(name: string, args: Record<string, unknown>): Promise<string | null>;
  now?: () => number;
}

export interface SessionConfig {
  token: string;
  wsUrl: string;
  model: string;
  reservationId: string | null;
  maxSessionSeconds: number;
}

export class GeminiLiveSession {
  private socket: SocketLike | null = null;
  private generation = 0;
  private ended = false;
  /** This connection has had its setupComplete. */
  private ready = false;
  private everLive = false;
  private resuming = false;
  private resumes = 0;
  private handle: string | null = null;
  private liveSince: number | null = null;
  private limitTimer: ReturnType<typeof setTimeout> | null = null;
  private setupTimer: ReturnType<typeof setTimeout> | null = null;
  /** Frames received but not yet handled (decoding is async); a close waits for them. */
  private pendingFrames = 0;
  private muted = false;
  private frames: Promise<void> = Promise.resolve();
  private pendingTools = new Set<string>();
  private readonly transcript: TranscriptAssembler;
  private readonly now: () => number;

  constructor(
    private readonly config: SessionConfig,
    private readonly deps: SessionDeps,
    private readonly cb: SessionCallbacks,
  ) {
    this.now = deps.now ?? Date.now;
    this.transcript = new TranscriptAssembler({
      update: (role, id, text) => cb.onTurnUpdate(role, id, text),
      finalize: (role, id, text) => cb.onTurnFinal(role, id, text),
    });
  }

  /** Open the first connection. Throws if the address is not Google's; the caller then calls `end("failed")`. */
  connect(): void {
    this.open(null);
  }

  /** One 16 kHz chunk from the microphone. Dropped while not connected or muted. */
  sendAudio(chunk: Int16Array): void {
    if (this.ended || !this.ready || this.muted) return;
    this.sendJson(buildAudioMessage(int16ToBase64(chunk)));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.deps.mic.setMuted(muted);
  }

  /** Send an arbitrary client message on the open connection. False when there is none. */
  sendMessage(message: unknown): boolean {
    if (this.ended || !this.ready) return false;
    return this.sendJson(message);
  }

  get isEnded(): boolean {
    return this.ended;
  }

  /** End the call. Safe to call from any path, any number of times. */
  end(reason: EndReason, error: string | null = null): void {
    if (this.ended) return;
    this.ended = true;
    if (this.limitTimer) clearTimeout(this.limitTimer);
    this.limitTimer = null;
    this.clearSetupTimer();
    this.generation += 1; // every handler of the old socket is now stale
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      try { socket.close(1000, "client ended"); } catch { /* noop */ }
    }
    this.pendingTools.clear();
    this.transcript.endTurn();
    try { this.deps.mic.stop(); } catch { /* noop */ }
    try { this.deps.player.close(); } catch { /* noop */ }

    // Clamped: a background tab or a sleeping laptop can fire the limit timer
    // late, and the learner is never charged past the limit the server set.
    const seconds = this.liveSince == null
      ? 0
      : Math.min(this.config.maxSessionSeconds, Math.max(0, Math.round((this.now() - this.liveSince) / 1000)));
    this.liveSince = null;
    this.cb.onSettle({ seconds, reservationId: this.config.reservationId, reason });
    this.cb.onEnded({ reason, error });
  }

  // ── Connection ──────────────────────────────────────────────────────────

  private open(resumeHandle: string | null): void {
    const generation = ++this.generation;
    this.ready = false;
    const url = buildSocketUrl(this.config.wsUrl, this.config.token); // throws, generically, for a bad address
    let socket: SocketLike;
    try {
      socket = this.deps.createSocket(url);
    } catch {
      // Not rethrown as it was: the constructor's message can quote the URL, and the URL holds the token.
      throw new Error(SOCKET_FAILED_MESSAGE);
    }
    this.socket = socket;
    this.clearSetupTimer();
    this.setupTimer = setTimeout(() => {
      this.setupTimer = null;
      if (generation !== this.generation || this.ended) return;
      if (this.everLive) this.end("dropped", DROPPED_MESSAGE);
      else this.end("failed", SETUP_TIMEOUT_MESSAGE);
    }, SETUP_TIMEOUT_MS);
    socket.onopen = () => {
      if (generation !== this.generation) return;
      this.sendJson(buildSetupMessage({ model: this.config.model, resumeHandle }));
    };
    socket.onmessage = (ev) => {
      if (generation !== this.generation) return;
      // Frames can arrive as Blobs that decode asynchronously; chain them so
      // two frames are never handled out of order.
      this.pendingFrames += 1;
      this.frames = this.frames
        .then(() => decodeServerFrame(ev.data))
        .then((events) => {
          if (generation !== this.generation) return;
          for (const event of events) this.onEvent(event);
        })
        .catch(() => { /* a frame that cannot be read is skipped */ })
        .then(() => { this.pendingFrames -= 1; });
    };
    socket.onerror = () => { /* the close that follows decides */ };
    socket.onclose = (ev) => {
      if (generation !== this.generation) return;
      if (this.pendingFrames === 0) {
        this.onClosed(ev.code, ev.reason);
        return;
      }
      // Frames received before the close are still decoding: let them land first
      // (the handle or the setupComplete the close decision reads may be in one).
      this.frames = this.frames.then(() => {
        if (generation !== this.generation) return; // ended, or replaced, meanwhile
        this.onClosed(ev.code, ev.reason);
      }).catch(() => { /* noop */ });
    };
  }

  private clearSetupTimer(): void {
    if (this.setupTimer) clearTimeout(this.setupTimer);
    this.setupTimer = null;
  }

  private onClosed(code?: number, reason?: string): void {
    if (this.ended) return;
    const wasReady = this.ready;
    this.ready = false;

    if (!this.everLive) {
      const detail = reason ? ` (${String(reason).slice(0, 200)})` : "";
      this.end("failed", `Gemini Live closed the connection before the call started${code ? `, code ${code}` : ""}${detail}.`);
      return;
    }

    const decision = decideOnDrop({
      ready: wasReady,
      wasResumeAttempt: this.resuming,
      handle: this.handle,
      resumesSoFar: this.resumes,
    });
    if (decision.action === "end") {
      this.end("dropped", DROPPED_MESSAGE);
      return;
    }
    this.resumes += 1;
    this.resuming = true;
    this.pendingTools.clear(); // their ids belong to the connection that died
    this.deps.player.flush();
    this.transcript.endTurn();
    this.cb.onReconnecting(true);
    try {
      this.open(decision.handle);
    } catch {
      this.end("dropped", DROPPED_MESSAGE);
    }
  }

  private sendJson(message: unknown): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== SOCKET_OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  // ── Server events ───────────────────────────────────────────────────────

  private onEvent(event: GeminiServerEvent): void {
    if (this.ended) return;
    switch (event.type) {
      case "setupComplete": {
        this.ready = true;
        this.clearSetupTimer();
        if (this.resuming) {
          this.resuming = false;
          this.cb.onReconnecting(false);
        }
        if (!this.everLive) {
          this.everLive = true;
          this.liveSince = this.now();
          // The hard stop is measured from the call going live, once, across
          // any number of resumed connections.
          this.limitTimer = setTimeout(() => this.end("limit", LIMIT_MESSAGE), this.config.maxSessionSeconds * 1000);
          this.cb.onLive();
        }
        return;
      }
      case "audio":
        this.deps.player.enqueue(event.pcm, event.sampleRate);
        return;
      case "interrupted":
        // Barge-in: what is playing and what is queued is stale, now.
        this.deps.player.flush();
        this.transcript.endTurn();
        return;
      case "turnComplete":
        this.transcript.endTurn();
        return;
      case "inputTranscript":
        this.transcript.push("user", event.text);
        return;
      case "outputTranscript":
        this.transcript.push("assistant", event.text);
        return;
      case "toolCall":
        void this.runToolCalls(event.calls);
        return;
      case "toolCallCancellation":
        for (const id of event.ids) this.pendingTools.delete(id);
        return;
      case "resumption":
        if (event.resumable && event.handle) this.handle = event.handle;
        return;
      case "goAway":
        // The close that follows is handled as a drop; nothing to do early.
        return;
      case "error":
        this.cb.onServerError(event.message);
        return;
    }
  }

  /**
   * Run the calls from one `toolCall` message and answer them together. A tool
   * that throws or stalls answers with an error result: an unanswered call
   * leaves the model waiting mid-conversation, which to the learner is a tutor
   * that stopped talking.
   */
  private async runToolCalls(calls: ToolCallRequest[]): Promise<void> {
    const generation = this.generation;
    for (const c of calls) this.pendingTools.add(c.id);
    const answers = await Promise.all(calls.map((c) => this.runOne(c)));
    if (this.ended || generation !== this.generation) return;
    const live = answers.filter((a) => this.pendingTools.has(a.id)); // cancelled ones are dropped
    for (const a of answers) this.pendingTools.delete(a.id);
    if (live.length > 0) this.sendJson(buildToolResponseMessage(live));
  }

  private async runOne(call: ToolCallRequest): Promise<FunctionResponseInput> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const text = await Promise.race([
        this.deps.runTool(call.name, call.args),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("tool timed out")), TOOL_TIMEOUT_MS);
        }),
      ]);
      return { id: call.id, name: call.name, result: text ?? TOOL_FAILED_TEXT };
    } catch {
      return { id: call.id, name: call.name, error: TOOL_FAILED_TEXT };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
