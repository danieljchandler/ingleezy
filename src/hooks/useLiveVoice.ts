// useLiveVoice — one voice call, on whichever engine is chosen.
//
// Both clients are mounted (hooks cannot be conditional); the one not chosen
// stays idle and costs nothing. Gemini Live is the default: the project runs on
// a Google AI Studio key, and Realtime needs an OpenAI key it may not have.
// `VITE_VOICE_ENGINE=realtime` flips the default for a build; an admin can also
// pick per call (VoiceEnginePicker). Each client names its engine in the mint,
// so the server always serves the engine the browser can speak.

import { useOpenAIRealtime } from "@/hooks/useOpenAIRealtime";
import { useGeminiLive } from "@/hooks/useGeminiLive";
import type { VoiceEngine } from "../../supabase/functions/_shared/liveVoiceCore";

interface LiveTurn {
  role: "user" | "assistant";
  text: string;
  partial?: boolean;
  hasDialectDrift?: boolean;
}

interface Options {
  onTurnFinalized?: (turn: LiveTurn) => void;
  onDialectDrift?: (leaks: string[]) => void;
  /** Which engine to use. Defaults to defaultVoiceEngine(). */
  engine?: VoiceEngine;
}

/** The build's default engine: Gemini unless VITE_VOICE_ENGINE says `realtime`. */
export function defaultVoiceEngine(raw: unknown = import.meta.env.VITE_VOICE_ENGINE): VoiceEngine {
  return typeof raw === "string" && raw.trim().toLowerCase() === "realtime" ? "realtime" : "gemini";
}

export function useLiveVoice({ engine, ...opts }: Options = {}) {
  const realtime = useOpenAIRealtime(opts);
  const gemini = useGeminiLive(opts);
  const chosen = engine ?? defaultVoiceEngine();
  const active = chosen === "realtime" ? realtime : gemini;
  return {
    status: active.status,
    error: active.error,
    turns: active.turns,
    muted: active.muted,
    setMuted: active.setMuted,
    start: active.start,
    stop: active.stop,
    remainingSeconds: active.remainingSeconds,
    engine: chosen,
  };
}

/** What the footer says the call runs on. */
export const ENGINE_NAME: Record<VoiceEngine, string> = {
  gemini: "Gemini Live",
  realtime: "ChatGPT Realtime",
};
