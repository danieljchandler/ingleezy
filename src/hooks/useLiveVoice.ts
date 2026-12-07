// useLiveVoice — one voice call, on whichever engine the server runs.
//
// Both clients are mounted (hooks cannot be conditional); the one not in use
// stays idle and costs nothing. Which one runs:
//
//   - An admin's explicit pick (VoiceEnginePicker), passed in as `engine`.
//   - Otherwise the server's default, asked once per page load
//     (`realtime-session-token` with `action: "engine"`), so `VOICE_ENGINE`
//     and the no-OpenAI-key rule on the server take effect without a rebuild.
//     Until that answer lands, Gemini: the project runs on a Google key.
//
// Each client names its engine in the mint; for a learner that is always the
// server's default, which the server accepts. The engine is latched when a
// call starts, so a pick that changes mid-call, or the late admin lookup,
// cannot swap the controls to the idle client and leave the call unstoppable.

import { useCallback, useEffect, useRef, useState } from "react";
import { useOpenAIRealtime } from "@/hooks/useOpenAIRealtime";
import { useGeminiLive } from "@/hooks/useGeminiLive";
import { isVoiceEngine, type VoiceEngine } from "../../supabase/functions/_shared/liveVoiceCore";

interface LiveTurn {
  role: "user" | "assistant";
  text: string;
  partial?: boolean;
  hasDialectDrift?: boolean;
}

interface Options {
  onTurnFinalized?: (turn: LiveTurn) => void;
  onDialectDrift?: (leaks: string[]) => void;
  /** An explicit pick (admins only). Omitted: the server's default. */
  engine?: VoiceEngine;
}

type StartArgs = Parameters<ReturnType<typeof useGeminiLive>["start"]>[0];

/** What the browser assumes before the server has said: Gemini. */
export const FALLBACK_ENGINE: VoiceEngine = "gemini";

let defaultEnginePromise: Promise<VoiceEngine> | null = null;

/** The server's default engine, asked once per page load. Never rejects. */
export function fetchDefaultVoiceEngine(): Promise<VoiceEngine> {
  if (!defaultEnginePromise) {
    defaultEnginePromise = fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/realtime-session-token`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        "apikey": import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "engine" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((p: { engine?: unknown } | null) => (isVoiceEngine(p?.engine) ? p.engine : FALLBACK_ENGINE))
      .catch(() => FALLBACK_ENGINE);
  }
  return defaultEnginePromise;
}

/** Test seam: forget the cached answer. */
export function resetDefaultVoiceEngineForTests() {
  defaultEnginePromise = null;
}

export function useLiveVoice({ engine: picked, ...opts }: Options = {}) {
  const realtime = useOpenAIRealtime(opts);
  const gemini = useGeminiLive(opts);
  const [serverDefault, setServerDefault] = useState<VoiceEngine | null>(null);
  const [latched, setLatched] = useState<VoiceEngine | null>(null);
  const clients = { realtime, gemini };

  useEffect(() => {
    let live = true;
    void fetchDefaultVoiceEngine().then((e) => { if (live) setServerDefault(e); });
    return () => { live = false; };
  }, []);

  const chosen: VoiceEngine = picked ?? serverDefault ?? FALLBACK_ENGINE;
  // The latched client stays in charge from start() until it is idle again
  // (an ended call's error stays on screen until the next start).
  const current: VoiceEngine = latched !== null && clients[latched].status !== "idle" ? latched : chosen;
  const active = clients[current];

  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const serverDefaultRef = useRef(serverDefault);
  serverDefaultRef.current = serverDefault;
  const startRealtime = realtime.start;
  const startGemini = gemini.start;
  const stopRealtime = realtime.stop;
  const stopGemini = gemini.stop;

  const start = useCallback(async (args: StartArgs) => {
    // Normally the default is already known by the time of a tap, so the start
    // stays synchronous inside it (iOS only lets audio start from a gesture).
    // The auto-starting practice panel can get here first and waits for it.
    const engine = pickedRef.current ?? serverDefaultRef.current ?? await fetchDefaultVoiceEngine();
    setLatched(engine);
    return engine === "realtime" ? startRealtime(args) : startGemini(args);
  }, [startRealtime, startGemini]);

  // Stops whichever client is running; both are safe to stop when idle.
  const stop = useCallback(() => {
    stopRealtime();
    stopGemini();
  }, [stopRealtime, stopGemini]);

  return {
    status: active.status,
    error: active.error,
    turns: active.turns,
    muted: active.muted,
    setMuted: active.setMuted,
    start,
    stop,
    remainingSeconds: active.remainingSeconds,
    engine: current,
  };
}

/** What the footer says the call runs on. */
export const ENGINE_NAME: Record<VoiceEngine, string> = {
  gemini: "Gemini Live",
  realtime: "ChatGPT Realtime",
};
