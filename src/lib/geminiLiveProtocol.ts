// geminiLiveProtocol — the Gemini Live wire format, pure: message builders, the
// server-message decoder, PCM conversion, the 16 kHz resampler and chunker, and
// the decision of what to do when the socket drops. No sockets, no audio, no
// React, so each piece is asserted directly.
//
// CONFIRMED against Google's docs on 2026-11-30:
//   - Token connect: `wss://generativelanguage.googleapis.com/ws/google.ai.
//     generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained
//     ?access_token=<token>` (aistudio.google.com/docs/live-api/get-started-
//     websocket; api-reference/live, "Ephemeral auth tokens").
//   - First message is `{ setup: { model: "models/<id>", ... } }`; the server
//     answers `{ setupComplete: {} }` and nothing else may be sent before it
//     (api-reference/live).
//   - Audio in: `{ realtimeInput: { audio: { data: <base64>, mimeType:
//     "audio/pcm;rate=16000" } } }`, raw 16-bit little-endian PCM, 16 kHz
//     (get-started-websocket; live-api/capabilities).
//   - Audio out: base64 in `serverContent.modelTurn.parts[].inlineData.data`,
//     always 24 kHz (live-api/capabilities: "Audio output always uses a sample
//     rate of 24kHz").
//   - `serverContent.interrupted`: stop playback and clear the queue
//     (api-reference/live; live-api/capabilities). `turnComplete`,
//     `inputTranscription.text`, `outputTranscription.text` likewise.
//   - Tools: `toolCall.functionCalls[{id,name,args}]` in, `toolResponse.
//     functionResponses[{id,name,response}]` out, matched by `id`;
//     `toolCallCancellation.ids` cancels (api-reference/live; get-started-
//     websocket).
//   - Resumption: `sessionResumptionUpdate.{newHandle,resumable}`, a handle is
//     passed back as `setup.sessionResumption.handle` (api-reference/live;
//     live-api/session-management). `goAway.timeLeft` warns of a disconnect.
//   - A token can reconnect for resumption "even if uses: 1"; resuming does not
//     count as a use (live-api/ephemeral-tokens; api-reference/live).
//
// NOT confirmed by the docs. Each is one function or constant below, so a
// correction after the first live call is a one-line edit. Searchable tag:
// UNVERIFIED(n).
//   1. buildSetupMessage: that a client `setup` is accepted, or required, on a
//      locked token, and that `sessionResumption.handle` in it is honoured (the
//      reference says a token with no field mask uses ITS setup "entirely" and
//      ignores the connection's, which would mean a resume starts a fresh
//      conversation).
//   2. AUDIO_CHUNK_SAMPLES: the docs give no chunk size.
//   3. decodeServerFrame: the frame encoding (the docs show JSON; the browser
//      may deliver it as text or as a Blob/ArrayBuffer, both handled).
//   4. parseGoAwayTimeLeft: the `timeLeft` wire format (a Duration; the
//      proto-JSON form is a string such as "50s").
//   5. outputRateFromMimeType: the mime type of output `inlineData` is not
//      documented; this reads `rate=` if present and otherwise assumes 24 kHz.
//   6. buildContextUpdateMessage: no documented way to add silent context
//      mid-call, so it sends nothing.
//   7. The server token has a 120 s `newSessionExpireTime` (the mint, not this file);
//      whether a RESUMED connection counts as a "new session" against it is not
//      stated. If it does, every resume is refused and the call ends cleanly.
//   8. How a server-side error arrives (`error` field shape).

export const GEMINI_INPUT_SAMPLE_RATE = 16000;
export const GEMINI_OUTPUT_SAMPLE_RATE = 24000; // UNVERIFIED(5) for the mime type; the rate is documented
export const GEMINI_INPUT_MIME_TYPE = `audio/pcm;rate=${GEMINI_INPUT_SAMPLE_RATE}`;

/** UNVERIFIED(2): 50 ms of 16 kHz audio per message. */
export const AUDIO_CHUNK_SAMPLES = 800;

/** The only host a minted `ws_url` may point at: the token is sent to it. */
export const GEMINI_WS_HOST = "generativelanguage.googleapis.com";

/** Resumes allowed in one call. The connection lasts ~10 min and a call ~15, so one or two is all a real call needs. */
export const MAX_RESUMES_PER_CALL = 2;

// ── Connect ────────────────────────────────────────────────────────────────

/** Whether the minted `ws_url` is the Google endpoint. Anything else never gets the token. */
export function isAllowedGeminiWsUrl(raw: string): boolean {
  // A bare trailing "?" or "#" parses to an empty search/hash, so check the raw
  // string: the token is appended as a query and must never land in a fragment.
  if (raw.includes("?") || raw.includes("#")) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "wss:" && url.hostname === GEMINI_WS_HOST && !url.search && !url.hash;
  } catch {
    return false;
  }
}

/** The socket URL: the minted endpoint plus the single-use token as `access_token`. */
export function buildSocketUrl(wsUrl: string, token: string): string {
  if (!isAllowedGeminiWsUrl(wsUrl)) throw new Error("The voice server address was not Google's Live endpoint.");
  return `${wsUrl}?access_token=${encodeURIComponent(token)}`;
}

// ── Client messages ────────────────────────────────────────────────────────

export interface GeminiSetupMessage {
  setup: {
    model: string;
    sessionResumption: { handle?: string };
  };
}

/**
 * UNVERIFIED(1). The first message of a connection.
 *
 * Everything that shapes the call (instructions, voice, tools, transcription,
 * response modality) is locked into the token by the server, so this carries
 * only what the connection itself needs: the model the token is for, and the
 * resumption block, with the latest handle on a resume. Nothing else is ever
 * put here, so the browser cannot override the locked config.
 */
export function buildSetupMessage(args: { model: string; resumeHandle?: string | null }): GeminiSetupMessage {
  const model = args.model.startsWith("models/") ? args.model : `models/${args.model}`;
  return {
    setup: {
      model,
      sessionResumption: args.resumeHandle ? { handle: args.resumeHandle } : {},
    },
  };
}

export function buildAudioMessage(base64Pcm: string) {
  return { realtimeInput: { audio: { data: base64Pcm, mimeType: GEMINI_INPUT_MIME_TYPE } } };
}

export interface FunctionResponseInput {
  id: string;
  name: string;
  /** Text for the model, or an error to hand back instead. */
  result?: string;
  error?: string;
}

export function buildToolResponseMessage(responses: FunctionResponseInput[]) {
  return {
    toolResponse: {
      functionResponses: responses.map((r) => ({
        id: r.id,
        name: r.name,
        response: r.error !== undefined ? { error: r.error } : { result: r.result ?? "" },
      })),
    },
  };
}

/** UNVERIFIED(6): there is no documented silent-context message, so this sends nothing. */
export function buildContextUpdateMessage(_note: string): unknown | null {
  return null;
}

// ── PCM ────────────────────────────────────────────────────────────────────

export function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

export function int16ToFloat(input: Int16Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) out[i] = input[i] / (input[i] < 0 ? 0x8000 : 0x7fff);
  return out;
}

/** Little-endian bytes, whatever the host's byte order. */
export function int16ToBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    bytes[i * 2] = samples[i] & 0xff;
    bytes[i * 2 + 1] = (samples[i] >> 8) & 0xff;
  }
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const count = Math.floor(binary.length / 2);
  const out = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    const v = (hi << 8) | lo;
    out[i] = v >= 0x8000 ? v - 0x10000 : v;
  }
  return out;
}

/**
 * Streaming linear-interpolation resampler, mono. Feed it the microphone's
 * frames at the context's own rate (44.1 or 48 kHz); it returns 16 kHz Int16.
 * State carries across calls so frame boundaries add no clicks.
 */
export class Resampler {
  private buffer = new Float32Array(0);
  private position = 0;
  private readonly step: number;

  constructor(
    private readonly inRate: number,
    private readonly outRate: number = GEMINI_INPUT_SAMPLE_RATE,
  ) {
    if (!(inRate > 0) || !(outRate > 0)) throw new Error("Sample rates must be positive.");
    this.step = inRate / outRate;
  }

  process(input: Float32Array): Int16Array {
    if (this.inRate === this.outRate) return floatToInt16(input);
    const merged = new Float32Array(this.buffer.length + input.length);
    merged.set(this.buffer, 0);
    merged.set(input, this.buffer.length);

    const out: number[] = [];
    let t = this.position;
    while (Math.floor(t) + 1 < merged.length) {
      const i = Math.floor(t);
      const frac = t - i;
      out.push(merged[i] * (1 - frac) + merged[i + 1] * frac);
      t += this.step;
    }
    const consumed = Math.min(Math.floor(t), merged.length);
    this.buffer = merged.slice(consumed);
    this.position = t - consumed;
    return floatToInt16(Float32Array.from(out));
  }
}

/** Collects Int16 samples and hands back fixed-size chunks; the remainder waits for the next call. */
export class Chunker {
  private pending = new Int16Array(0);

  constructor(private readonly size: number = AUDIO_CHUNK_SAMPLES) {}

  push(samples: Int16Array): Int16Array[] {
    const merged = new Int16Array(this.pending.length + samples.length);
    merged.set(this.pending, 0);
    merged.set(samples, this.pending.length);
    const chunks: Int16Array[] = [];
    let offset = 0;
    while (merged.length - offset >= this.size) {
      chunks.push(merged.slice(offset, offset + this.size));
      offset += this.size;
    }
    this.pending = merged.slice(offset);
    return chunks;
  }
}

/**
 * Gapless playback scheduling: each chunk starts exactly where the last one
 * ends, or `lead` seconds from now if the queue ran dry.
 */
export class PlaybackClock {
  private cursor = 0;

  constructor(private readonly lead: number = 0.05) {}

  /** Start time (context seconds) for a chunk `duration` seconds long. */
  schedule(now: number, duration: number): number {
    const start = Math.max(now + this.lead, this.cursor);
    this.cursor = start + duration;
    return start;
  }

  reset(): void {
    this.cursor = 0;
  }
}

// ── Server messages ────────────────────────────────────────────────────────

export interface ToolCallRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type GeminiServerEvent =
  | { type: "setupComplete" }
  | { type: "audio"; pcm: Int16Array; sampleRate: number }
  | { type: "interrupted" }
  | { type: "turnComplete" }
  | { type: "inputTranscript"; text: string }
  | { type: "outputTranscript"; text: string }
  | { type: "toolCall"; calls: ToolCallRequest[] }
  | { type: "toolCallCancellation"; ids: string[] }
  | { type: "resumption"; handle: string | null; resumable: boolean }
  | { type: "goAway"; timeLeftMs: number | null }
  | { type: "error"; message: string };

/** UNVERIFIED(5): `rate=` from the part's mime type if there is one, else the documented 24 kHz. */
export function outputRateFromMimeType(mimeType: unknown): number {
  if (typeof mimeType === "string") {
    const m = /rate=(\d{4,6})/.exec(mimeType);
    if (m) return Number(m[1]);
  }
  return GEMINI_OUTPUT_SAMPLE_RATE;
}

/** UNVERIFIED(4): a protobuf Duration as "50s" / "1.5s", or as `{ seconds, nanos }`. */
export function parseGoAwayTimeLeft(raw: unknown): number | null {
  if (typeof raw === "string") {
    const m = /^(\d+(?:\.\d+)?)s$/.exec(raw.trim());
    return m ? Math.round(Number(m[1]) * 1000) : null;
  }
  if (raw && typeof raw === "object") {
    const d = raw as { seconds?: unknown; nanos?: unknown };
    const seconds = Number(d.seconds ?? 0);
    const nanos = Number(d.nanos ?? 0);
    if (Number.isFinite(seconds) && Number.isFinite(nanos)) return Math.round(seconds * 1000 + nanos / 1e6);
  }
  return null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** One parsed message (already JSON) to the events it carries, in the order they must be acted on. */
export function decodeServerMessage(msg: unknown): GeminiServerEvent[] {
  if (!isRecord(msg)) return [];
  const events: GeminiServerEvent[] = [];

  if ("setupComplete" in msg) events.push({ type: "setupComplete" });

  const content = msg.serverContent;
  if (isRecord(content)) {
    // Interruption first: audio that rides in the same message is stale.
    if (content.interrupted === true) events.push({ type: "interrupted" });
    const turn = content.modelTurn;
    if (isRecord(turn) && Array.isArray(turn.parts) && content.interrupted !== true) {
      for (const part of turn.parts) {
        const inline = isRecord(part) ? part.inlineData : undefined;
        if (isRecord(inline) && typeof inline.data === "string" && inline.data) {
          events.push({
            type: "audio",
            pcm: base64ToInt16(inline.data),
            sampleRate: outputRateFromMimeType(inline.mimeType),
          });
        }
      }
    }
    const inT = content.inputTranscription;
    if (isRecord(inT) && typeof inT.text === "string" && inT.text) events.push({ type: "inputTranscript", text: inT.text });
    const outT = content.outputTranscription;
    if (isRecord(outT) && typeof outT.text === "string" && outT.text) events.push({ type: "outputTranscript", text: outT.text });
    if (content.turnComplete === true) events.push({ type: "turnComplete" });
  }

  const toolCall = msg.toolCall;
  if (isRecord(toolCall) && Array.isArray(toolCall.functionCalls)) {
    const calls: ToolCallRequest[] = [];
    for (const c of toolCall.functionCalls) {
      if (!isRecord(c)) continue;
      const id = typeof c.id === "string" ? c.id : "";
      const name = typeof c.name === "string" ? c.name : "";
      if (!id || !name) continue; // a call with no id cannot be answered
      calls.push({ id, name, args: isRecord(c.args) ? c.args : {} });
    }
    if (calls.length > 0) events.push({ type: "toolCall", calls });
  }

  const cancel = msg.toolCallCancellation;
  if (isRecord(cancel) && Array.isArray(cancel.ids)) {
    events.push({ type: "toolCallCancellation", ids: cancel.ids.filter((i): i is string => typeof i === "string") });
  }

  const resumption = msg.sessionResumptionUpdate;
  if (isRecord(resumption)) {
    const handle = typeof resumption.newHandle === "string" && resumption.newHandle ? resumption.newHandle : null;
    events.push({ type: "resumption", handle, resumable: resumption.resumable === true && handle !== null });
  }

  if (isRecord(msg.goAway)) events.push({ type: "goAway", timeLeftMs: parseGoAwayTimeLeft(msg.goAway.timeLeft) });

  // UNVERIFIED(8): the shape of a server-side error is not documented.
  if (isRecord(msg.error)) {
    events.push({ type: "error", message: typeof msg.error.message === "string" ? msg.error.message : "Voice server error" });
  }
  return events;
}

function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === "function") return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/** UNVERIFIED(3): a socket frame is JSON text, or the same bytes as a Blob / ArrayBuffer. */
export async function decodeServerFrame(data: unknown): Promise<GeminiServerEvent[]> {
  let text: string;
  if (typeof data === "string") text = data;
  else if (typeof Blob !== "undefined" && data instanceof Blob) text = await readBlobText(data);
  else if (Object.prototype.toString.call(data) === "[object ArrayBuffer]") text = new TextDecoder().decode(data as ArrayBuffer);
  else return [];
  try {
    return decodeServerMessage(JSON.parse(text));
  } catch {
    return [];
  }
}

// ── Dropped connections ────────────────────────────────────────────────────

export type DropDecision =
  | { action: "resume"; handle: string }
  | { action: "end"; reason: "no_handle" | "resume_failed" | "too_many_resumes" };

/**
 * What to do when the socket closes and WE did not close it.
 *
 * Resume ONCE per drop, with the latest handle. The close of a connection that
 * never became ready, while a resume was in flight, is that resume failing:
 * end, do not try again. A resumed connection that did become ready counts as
 * a fresh start, so the next drop (the ~10 minute limit again) gets its own
 * single attempt, capped at MAX_RESUMES_PER_CALL for the whole call so a
 * connection that opens and dies in a loop cannot spin.
 */
export function decideOnDrop(state: {
  ready: boolean;
  wasResumeAttempt: boolean;
  handle: string | null;
  resumesSoFar: number;
}): DropDecision {
  if (!state.ready && state.wasResumeAttempt) return { action: "end", reason: "resume_failed" };
  if (!state.handle) return { action: "end", reason: "no_handle" };
  if (state.resumesSoFar >= MAX_RESUMES_PER_CALL) return { action: "end", reason: "too_many_resumes" };
  return { action: "resume", handle: state.handle };
}
