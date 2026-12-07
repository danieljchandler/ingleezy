// useGeminiLive — the voice client for the `gemini` engine (Google's Gemini
// Live over a WebSocket), beside useOpenAIRealtime and exposing the same shape
// to the voice UI: status, error, turns, muted, start, stop, remainingSeconds,
// plus interrupted and engine.
//
// Ported from Hikaya. A thin shell: the protocol, audio and call logic live in
// src/lib (geminiLiveProtocol, geminiLiveAudio, geminiLiveSession,
// geminiLiveClientMint, geminiLiveTranscript); this hook owns React state, the
// mint request and the settle report. The mint sends `engine: "gemini"` and no
// SDP, gets a single-use token locked to the call's config, and the socket
// carries only audio and a minimal setup. Ingleezy's tutor has no tools, so
// none are declared at mint time; a stray toolCall is answered with a failure.
//
// Settling: every way a call ends (hang-up, error, unmount, tab close, the time
// limit, a failed resume) goes through GeminiLiveSession.end(), which settles
// once. Nothing in this file posts a report except that one callback.

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { postVoiceUsageReport } from "@/lib/liveVoiceReport";
import {
  AUDIO_WORKLET_UNSUPPORTED,
  buildGeminiMintBody,
  describeMintFailure,
  describeStartError,
  parseGeminiMint,
} from "@/lib/geminiLiveClientMint";
import { createPcmPlayer, startMicCapture, supportsAudioWorklet, type CaptureHandle } from "@/lib/geminiLiveAudio";
import { GeminiLiveSession, type SocketLike } from "@/lib/geminiLiveSession";
import type { VoiceEngine } from "../../supabase/functions/_shared/liveVoiceCore";
import type { LiveStatus } from "@/hooks/useOpenAIRealtime";

interface LiveTurn {
  role: "user" | "assistant";
  text: string;
  partial?: boolean;
  hasDialectDrift?: boolean;
}

interface InternalLiveTurn extends LiveTurn {
  _id: string;
}

interface StartArgs {
  dialect: string;
  difficulty: string;
  topicHint?: string;
  mode?: "practice" | "assistant";
  /** Serialized page context for assistant mode, appended to the instructions server-side. */
  context?: string;
}

interface Options {
  onTurnFinalized?: (turn: LiveTurn) => void;
  onDialectDrift?: (leaks: string[]) => void;
}

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g;

/**
 * Drift: the immersion partner slipping out of English, as in
 * useOpenAIRealtime. Only practice calls are held to it; the assistant persona
 * explains in the learner's dialect by design.
 */
function detectLiveLeaks(text: string): string[] {
  if (!text) return [];
  return (text.match(ARABIC_RE) ?? []).map((m) => m.trim()).filter(Boolean).slice(0, 5);
}

function newAudioContext(): AudioContext {
  const Ctor = window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error(AUDIO_WORKLET_UNSUPPORTED);
  return new Ctor();
}

export function useGeminiLive(opts: Options = {}) {
  const [status, setStatus] = useState<LiveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<InternalLiveTurn[]>([]);
  const [muted, setMuted] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [engine, setEngine] = useState<VoiceEngine | null>(null);

  const sessionRef = useRef<GeminiLiveSession | null>(null);
  const startingRef = useRef(false);
  // Bumped by every stop(): a start still waiting on the mic or the mint sees
  // the change and tears down instead of going live behind the learner's back.
  const startEpochRef = useRef(0);
  const modeRef = useRef<"practice" | "assistant">("practice");
  const accessTokenRef = useRef<string | null>(null);
  const mutedRef = useRef(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  mutedRef.current = muted;
  useEffect(() => {
    sessionRef.current?.setMuted(muted);
  }, [muted]);

  const upsertTurn = useCallback((role: "user" | "assistant", id: string, text: string, partial: boolean) => {
    setTurns((prev) => {
      const idx = prev.findIndex((t) => t._id === id);
      const next: InternalLiveTurn = { role, text, partial, _id: id };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...next };
        return copy;
      }
      return [...prev, next];
    });
  }, []);

  const finalizeTurn = useCallback((role: "user" | "assistant", id: string, finalText: string) => {
    let drift = false;
    if (role === "assistant" && finalText && modeRef.current === "practice") {
      const leaks = detectLiveLeaks(finalText);
      if (leaks.length > 0) {
        drift = true;
        optsRef.current.onDialectDrift?.(leaks);
      }
    }
    setTurns((prev) =>
      prev.map((t) => (t._id === id ? { ...t, text: finalText, partial: false, hasDialectDrift: drift } : t)),
    );
    if (finalText.trim()) optsRef.current.onTurnFinalized?.({ role, text: finalText, hasDialectDrift: drift });
  }, []);

  /** End the running call, any way. Safe with no call, and stable (the unmount effect depends on it). */
  const stop = useCallback(() => {
    startEpochRef.current += 1;
    const session = sessionRef.current;
    if (session) {
      setStatus("ending");
      session.end("hangup");
    } else if (startingRef.current) {
      // Stopped while the mic or the mint was still pending: the abandoned
      // start tears itself down when it next resumes (it sees the epoch moved),
      // but the learner is idle now, and a new start must be allowed.
      startingRef.current = false;
      setStatus("idle");
    }
  }, []);

  // Closing the tab never runs React cleanup; pagehide does run, and the
  // keepalive report it triggers is the one that survives the unload.
  useEffect(() => {
    const onPageHide = () => sessionRef.current?.end("pagehide");
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  useEffect(() => () => {
    startEpochRef.current += 1;
    sessionRef.current?.end("unmount");
  }, []);

  const start = useCallback(async ({ dialect, difficulty, topicHint, mode, context }: StartArgs) => {
    if (startingRef.current || sessionRef.current) return;
    startingRef.current = true;
    const epoch = ++startEpochRef.current;
    const cancelled = () => epoch !== startEpochRef.current;

    modeRef.current = mode === "assistant" ? "assistant" : "practice";
    setError(null);
    setInterrupted(false);
    setTurns([]);
    setStatus("connecting");

    let ctx: AudioContext | null = null;
    let capture: CaptureHandle | null = null;
    let player: ReturnType<typeof createPcmPlayer> | null = null;
    const teardown = () => {
      try { capture?.stop(); } catch { /* noop */ }
      try { player?.close(); } catch { /* noop */ }
      try { void ctx?.close(); } catch { /* noop */ }
    };

    try {
      // Built synchronously, inside the tap that started the call, so the
      // browser lets it play (iOS Safari is the strict one).
      ctx = newAudioContext();
      if (!supportsAudioWorklet(ctx)) throw new Error(AUDIO_WORKLET_UNSUPPORTED);
      void ctx.resume?.();
      player = createPcmPlayer(ctx);

      // The mic is asked for before the mint, so a refusal costs no minutes.
      let session: GeminiLiveSession | null = null;
      capture = await startMicCapture(ctx, (chunk) => session?.sendAudio(chunk));
      if (cancelled()) { teardown(); return; }

      const { data: { session: auth } } = await supabase.auth.getSession();
      const token = auth?.access_token ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      accessTokenRef.current = token;
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/realtime-session-token`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "apikey": import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildGeminiMintBody({ dialect, difficulty, topicHint, mode, context })),
      });
      if (!resp.ok) throw new Error(describeMintFailure(resp.status, await resp.text()));
      const raw = await resp.json().catch(() => null);
      let mint: ReturnType<typeof parseGeminiMint>;
      try {
        mint = parseGeminiMint(raw);
      } catch (parseError) {
        // The server already placed a hold; an answer the browser refuses to
        // use must give it back, or the minutes stay charged until it times out.
        const held = (raw as { reservation_id?: unknown } | null)?.reservation_id;
        if (typeof held === "string" && held) {
          void postVoiceUsageReport({ token, mode: modeRef.current, seconds: 0, engine: "gemini", reservationId: held });
        }
        throw parseError;
      }
      if (cancelled()) {
        // Minted but never used: release the hold.
        void postVoiceUsageReport({ token, mode: modeRef.current, seconds: 0, engine: "gemini", reservationId: mint.reservationId });
        teardown();
        return;
      }
      if (mint.voiceRemainingSeconds !== null) setRemainingSeconds(mint.voiceRemainingSeconds);
      setEngine("gemini");

      const liveCtx = ctx;
      session = new GeminiLiveSession(
        {
          token: mint.token,
          wsUrl: mint.wsUrl,
          model: mint.model,
          reservationId: mint.reservationId,
          maxSessionSeconds: mint.maxSessionSeconds,
        },
        {
          createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
          player,
          mic: capture,
          // No tools are declared at mint time; anything the model calls anyway
          // gets a failed result rather than an unanswered call.
          runTool: async () => null,
        },
        {
          onLive: () => setStatus("live"),
          onReconnecting: (reconnecting) => setInterrupted(reconnecting),
          onTurnUpdate: (role, id, text) => upsertTurn(role, id, text, true),
          onTurnFinal: (role, id, text) => finalizeTurn(role, id, text),
          onServerError: (message) => setError(message),
          onSettle: ({ seconds, reservationId, reason }) => {
            const settle = (t: string) =>
              void postVoiceUsageReport({ token: t, mode: modeRef.current, seconds, engine: "gemini", reservationId })
                .then((remaining) => { if (remaining !== null) setRemainingSeconds(remaining); });
            const cached = accessTokenRef.current;
            // A closing tab: only a keepalive fetch that leaves synchronously
            // survives, so the cached token is the only option there.
            if (reason === "pagehide" && cached) { settle(cached); return; }
            // Otherwise read the session again: a 15-minute call can outlive
            // the JWT it started with, and a settle sent with an expired one is
            // refused, leaving the whole hold charged.
            void supabase.auth.getSession()
              .then(({ data }) => data.session?.access_token ?? cached ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
              .catch(() => cached ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
              .then(settle);
          },
          onEnded: ({ error: message }) => {
            if (sessionRef.current === session) sessionRef.current = null;
            try { void liveCtx.close(); } catch { /* noop */ }
            setInterrupted(false);
            if (message) {
              setError(message);
              setStatus("error");
            } else {
              setStatus("idle");
            }
          },
        },
      );
      sessionRef.current = session;
      if (mutedRef.current) session.setMuted(true);
      session.connect();
    } catch (e) {
      // A start the learner already abandoned (stop during connect): the status
      // is idle and stays idle; a late mic or mint failure is not theirs to see.
      if (cancelled()) { teardown(); return; }
      console.error("[gemini-live] start error", e);
      const failed = sessionRef.current;
      if (failed) {
        failed.end("failed", describeStartError(e));
      } else {
        teardown();
        setError(describeStartError(e));
        setStatus("error");
      }
    } finally {
      // Only the start that is still current may clear the flag: a cancelled
      // one was cleared by stop(), and a newer start may be holding it.
      if (!cancelled()) startingRef.current = false;
    }
  }, [finalizeTurn, upsertTurn]);

  return {
    status,
    error,
    interrupted,
    turns,
    muted,
    setMuted,
    start,
    stop,
    remainingSeconds,
    engine,
  };
}
