// liveVoiceCore — the pure half of the live voice call: which engine serves it.
//
// Ported from Hikaya (C:\dev\arabic-buddy, same file), cut down to the two
// engines Ingleezy runs:
//
//   realtime — OpenAI's Realtime API (gpt-realtime-2) over WebRTC. Needs
//              OPENAI_API_KEY.
//   gemini   — Google's Gemini Live over a WebSocket, with a one-use ephemeral
//              token minted here. Needs GEMINI_API_KEY.
//
// Hikaya's GPT-Live and Munsit engines are not ported: Ingleezy has neither key
// nor agent for them.
//
// Everything here is pure — no Deno.env, no fetch — so the choice can be
// asserted on directly from Vitest.

/** The Realtime API model. */
export const REALTIME_MODEL = "gpt-realtime-2";

/** Every engine a call can run on. The mint, the report and the picker all read this list. */
export const VOICE_ENGINES = ["realtime", "gemini"] as const;

export type VoiceEngine = (typeof VOICE_ENGINES)[number];

export function isVoiceEngine(value: unknown): value is VoiceEngine {
  return typeof value === "string" && (VOICE_ENGINES as readonly string[]).includes(value);
}

/**
 * The longest a single call on the `gemini` engine may hold. Google's limit for
 * an audio-only Live session without context compression is 15 minutes
 * (aistudio.google.com/docs/live-api/session-management, per Hikaya's note of
 * 2026-11-30), and compression is not enabled, so a longer hold would charge
 * for time the session cannot run.
 */
export const GEMINI_LIVE_MAX_SESSION_SECONDS = 15 * 60;

/** What to hold for a metered call on `engine`: the shared hold, capped per engine. */
export function engineHoldSeconds(engine: VoiceEngine, shared: number): number {
  if (engine === "gemini") return Math.min(shared, GEMINI_LIVE_MAX_SESSION_SECONDS);
  return shared;
}

/**
 * The default engine, from the `VOICE_ENGINE` secret's raw value and whether an
 * OpenAI key is configured.
 *
 * Without an OpenAI key Realtime cannot connect at all, so Gemini is the
 * default whatever the secret says. With one, `VOICE_ENGINE=gemini` picks
 * Gemini and anything else (unset, a typo) keeps Realtime, the engine the app
 * shipped on.
 */
export function resolveVoiceEngine(raw: string | null | undefined, hasOpenAiKey: boolean): VoiceEngine {
  if (!hasOpenAiKey) return "gemini";
  return raw?.trim().toLowerCase() === "gemini" ? "gemini" : "realtime";
}

export type EngineChoice =
  | { ok: true; engine: VoiceEngine; /** True when an admin's request decided it. */ chosen: boolean }
  | { ok: false; error: "unknown_engine" | "engine_not_allowed" };

/**
 * Which engine serves this mint.
 *
 * The server's default (resolveVoiceEngine) decides. The browser asks for it
 * first (`action: "engine"`), so its client and the mint agree, and a change to
 * `VOICE_ENGINE` takes effect without a rebuild. An admin may name either
 * engine; anyone else may name only the default, because the engines differ in
 * upstream cost per minute even though both draw on the same minute budget. A
 * learner naming the other engine is refused (`engine_not_allowed`) rather
 * than silently served the default their client cannot speak. A named engine
 * we do not run is refused too. Both refusals come before any hold.
 *
 * A bundle from before this change sends no `client_api` and speaks only the
 * Realtime events, so it is served Realtime whatever it asked.
 */
export function pickVoiceEngine(input: {
  requested: unknown;
  isAdmin: boolean;
  defaultRaw: string | null | undefined;
  hasOpenAiKey: boolean;
  clientApi: number;
}): EngineChoice {
  const wanted = input.requested !== undefined && input.requested !== null ? input.requested : undefined;
  if (wanted !== undefined && !isVoiceEngine(wanted)) return { ok: false, error: "unknown_engine" };
  if (input.clientApi < 2) return { ok: true, engine: "realtime", chosen: false };
  const fallback = resolveVoiceEngine(input.defaultRaw, input.hasOpenAiKey);
  if (wanted === undefined || wanted === fallback) return { ok: true, engine: fallback, chosen: false };
  if (!input.isAdmin) return { ok: false, error: "engine_not_allowed" };
  return { ok: true, engine: wanted, chosen: true };
}
