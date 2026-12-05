// The browser's side of the Gemini Live mint: build the request, read the
// answer, and turn every way the start can fail into a sentence for the error UI.
// (The server side is `supabase/functions/_shared/geminiLiveMint.ts`.)

import { isAllowedGeminiWsUrl } from "@/lib/geminiLiveProtocol";
import { GEMINI_LIVE_MAX_SESSION_SECONDS } from "../../supabase/functions/_shared/liveVoiceCore";

export interface GeminiMint {
  token: string;
  wsUrl: string;
  /** From the mint response: the browser never names a model itself. */
  model: string;
  reservationId: string | null;
  maxSessionSeconds: number;
  voiceRemainingSeconds: number | null;
}

export interface GeminiMintRequest {
  dialect: string;
  difficulty: string;
  topicHint?: string;
  mode?: "practice" | "assistant";
  /** Serialized page context for assistant mode, appended to the instructions server-side. */
  context?: string;
}

/** The mint body. `engine: "gemini"` and no `sdp`: nothing else about the call is the browser's to set. */
export function buildGeminiMintBody(req: GeminiMintRequest): Record<string, unknown> {
  return {
    dialect: req.dialect,
    difficulty: req.difficulty,
    topicHint: req.topicHint,
    mode: req.mode,
    context: req.context,
    client_api: 2,
    engine: "gemini",
  };
}

/** Reads a 200 answer; throws a plain Error naming what was missing. */
export function parseGeminiMint(payload: unknown): GeminiMint {
  const p = (payload ?? {}) as Record<string, unknown>;
  if (p.engine !== "gemini") throw new Error("The server did not start a Gemini Live call. Pick the engine again.");
  const token = typeof p.value === "string" ? p.value : "";
  const wsUrl = typeof p.ws_url === "string" ? p.ws_url : "";
  const model = typeof p.model === "string" ? p.model : "";
  if (!token || !wsUrl || !model) throw new Error("The Gemini Live session response was incomplete.");
  if (!isAllowedGeminiWsUrl(wsUrl)) throw new Error("The Gemini Live session pointed at an unexpected address, so it was not opened.");
  const max = typeof p.max_session_seconds === "number" && p.max_session_seconds > 0
    ? p.max_session_seconds
    : GEMINI_LIVE_MAX_SESSION_SECONDS;
  return {
    token,
    wsUrl,
    model,
    reservationId: typeof p.reservation_id === "string" && p.reservation_id ? p.reservation_id : null,
    maxSessionSeconds: max,
    voiceRemainingSeconds: typeof p.voice_remaining_seconds === "number" ? p.voice_remaining_seconds : null,
  };
}

/** A failed mint (non-2xx) as a message for the learner. */
export function describeMintFailure(status: number, bodyText: string): string {
  let parsed: { error?: unknown; message?: unknown; details?: unknown } = {};
  try { parsed = JSON.parse(bodyText); } catch { /* not JSON */ }
  // The server answers 503 for an engine it cannot run (Hikaya used 404).
  if ((status === 503 || status === 404) && parsed.error === "engine_unavailable") {
    return "That voice engine is switched off right now. Pick another voice engine.";
  }
  const detail = parsed.details ?? parsed.message ?? parsed.error ?? bodyText;
  return `Voice token failed (${status}): ${String(detail).slice(0, 300)}`;
}

/** Microphone and audio-engine failures, as messages. Anything else keeps its own text. */
export function describeStartError(error: unknown): string {
  const name = error instanceof DOMException || (error instanceof Error) ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone access was blocked. Allow the microphone for this site in your browser, then start the call again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No microphone was found. Plug one in or pick another input, then start the call again.";
  }
  if (name === "NotReadableError") {
    return "The microphone is in use by another app. Close it there, then start the call again.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "Failed to start voice session";
}

export const AUDIO_WORKLET_UNSUPPORTED =
  "This browser can't capture microphone audio for Gemini Live (no AudioWorklet). Use a current Chrome, Edge or Safari, or pick another voice engine.";
