// geminiLiveMint — the Gemini voice engine's mint (ported from Hikaya): a one-use ephemeral token for
// Google's Live API, locked to the tutor's session config so the browser can
// open the socket and nothing else.
//
// No Deno globals: the key, the clock, `fetch` and the hold are all passed in,
// so the order of operations (key, reserve, mint, release on failure) and
// the exact request body are asserted from Vitest as well as from the edge
// harness. The API key is only ever an argument to one request header; nothing
// here logs it, returns it, or logs Google's response body.
//
// Request shape, checked live against Google on 2026-12-05 (see PR 55):
//   POST https://generativelanguage.googleapis.com/v1beta/auth_tokens, header
//   x-goog-api-key; body { uses, expireTime, newSessionExpireTime,
//   bidiGenerateContentSetup: { model, generationConfig: { responseModalities,
//   speechConfig }, systemInstruction, ...transcription, sessionResumption } };
//   the answer carries the token in `name`. This is the REST shape the
//   @google/genai SDK sends for `liveConnectConstraints` (src/converters/
//   _tokens_converters.ts). Hikaya's `liveConnectConstraints` body is what the
//   SDK takes, not what the wire takes: Google answers 400 "Unknown name
//   liveConnectConstraints". No `fieldMask` is sent: per the SDK (tokens.ts,
//   convertBidiSetupToTokenSetup) that locks every field in the setup.
import { LIVE_VOICE_MODEL_IDS } from "./modelRegistry.ts";
import { GEMINI_LIVE_MAX_SESSION_SECONDS } from "./liveVoiceCore.ts";

export const GEMINI_AUTH_TOKENS_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";

/** Where the browser connects with the token as `access_token`; carries no secret. */
export const GEMINI_LIVE_WS_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

/** The browser has this long to open its socket after the mint (permission prompt, setup). */
export const NEW_SESSION_WINDOW_SECONDS = 120;

/** How long Google gets to answer before the mint gives up and gives the hold back. */
export const MINT_TIMEOUT_MS = 10_000;

/** Gemini's prebuilt voice; Google's docs example is `Kore`. `GEMINI_LIVE_VOICE` overrides it. */
export const DEFAULT_GEMINI_VOICE = "Kore";

export interface GeminiTokenRequestArgs {
  instructions: string;
  /** The Live model id, bare (no `models/`). Defaults to LIVE_VOICE_MODEL_IDS.GEMINI_LIVE; `GEMINI_LIVE_MODEL` overrides it. */
  model?: string;
  voice: string;
  now: Date;
  /** The most the call may run: the hold, or the engine cap when nothing is held. */
  maxSessionSeconds: number;
}

/** The model to mint for: an override when it is a plausible bare id, else the registry's. */
export function geminiLiveModel(override?: string | null): string {
  const raw = override?.trim().replace(/^models\//, "") ?? "";
  return /^[a-z0-9][a-z0-9.-]{2,80}$/.test(raw) ? raw : LIVE_VOICE_MODEL_IDS.GEMINI_LIVE;
}

const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * The `auth_tokens` request body. Ingleezy's tutor has no tools (Hikaya's
 * assistant does), so none are declared and the socket never sees a toolCall.
 */
export function buildGeminiTokenRequest(args: GeminiTokenRequestArgs) {
  const { instructions, voice, now, maxSessionSeconds } = args;
  const model = geminiLiveModel(args.model);
  // Never later than the token itself: a hold shorter than the window ends first.
  const startsBy = new Date(now.getTime() + Math.min(NEW_SESSION_WINDOW_SECONDS, maxSessionSeconds) * 1000);
  // The token dies when the hold does: `expireTime` is the mint plus the
  // seconds held, not plus a start-up window on top. A metered call is charged
  // at most what was held, so a token that outlived the hold would let a
  // session run on past what any settlement can bill. The cost of the choice:
  // the learner's time to open the socket (up to the new-session window) comes
  // out of the held time, so a call that starts late gets that much less. The
  // alternative, holding the window too, is not available: the hold is already
  // capped by the learner's remaining balance, and cannot be raised past it.
  // UNVERIFIED: that Google ends a session already running when `expireTime`
  // passes (rather than only refusing new connections); the first live call
  // must confirm it. If it does not, the client's own timer is the only bound.
  const expiresAt = new Date(now.getTime() + maxSessionSeconds * 1000);
  const body = {
    uses: 1,
    expireTime: iso(expiresAt),
    newSessionExpireTime: iso(startsBy),
    bidiGenerateContentSetup: {
      model: `models/${model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
      systemInstruction: { parts: [{ text: instructions }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      sessionResumption: {},
    },
  };
  return {
    body,
    model,
    expireTime: body.expireTime,
    newSessionExpireTime: body.newSessionExpireTime,
  };
}

export type GeminiMintResult =
  | { kind: "no_key" }
  /** A metered caller's hold could not be written, so no token was asked for. */
  | { kind: "no_hold" }
  | {
    kind: "ok";
    token: string;
    model: string;
    expireTime: string;
    newSessionExpireTime: string;
    maxSessionSeconds: number;
  }
  | { kind: "failed"; upstreamStatus: number | null };

export interface RunGeminiMintArgs extends Omit<GeminiTokenRequestArgs, "now" | "maxSessionSeconds"> {
  apiKey: string | null | undefined;
  /** Seconds to hold for a metered caller; null for an unmetered one, who reserves nothing. */
  holdSeconds: number | null;
  /**
   * Writes the hold (a no-op for an unmetered caller). Called once, only after
   * the key passes. Resolves `false` when a metered caller's hold could
   * not be written (the reservation helper fails open, returning no id rather
   * than throwing); anything else, including nothing, means the hold stands or
   * none was needed.
   */
  reserve: () => Promise<void | boolean>;
  /** Gives the hold back. Called once, only when the mint fails after `reserve`. */
  release: () => Promise<void>;
  now?: Date;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Reserve first, then mint. No reservation, no token: the key is
 * checked before anything is held, a hold is written before Google is asked,
 * a metered caller whose hold could not be written is refused (`no_hold`)
 * without Google being asked, and any failure after `reserve` was called gives
 * the hold back exactly once: a `reserve` that throws part-way (its write may
 * already have landed), a network error, a timeout, a non-2xx answer and a
 * malformed answer. A `release` that rejects is swallowed, never retried and
 * never turned into a throw. An unmetered caller (`holdSeconds` null) holds
 * nothing and is never refused for it. Never throws.
 */
export async function runGeminiLiveMint(args: RunGeminiMintArgs): Promise<GeminiMintResult> {
  if (!args.apiKey) return { kind: "no_key" };

  const maxSessionSeconds = args.holdSeconds === null
    ? GEMINI_LIVE_MAX_SESSION_SECONDS
    : Math.min(args.holdSeconds, GEMINI_LIVE_MAX_SESSION_SECONDS);
  const request = buildGeminiTokenRequest({
    instructions: args.instructions,
    voice: args.voice,
    model: args.model,
    now: args.now ?? new Date(),
    maxSessionSeconds,
  });

  let released = false;
  const releaseOnce = async () => {
    if (released) return;
    released = true;
    try {
      await args.release();
    } catch {
      // A failed give-back is the caller's to log; it must not become a
      // second release or an unhandled throw on the way out.
    }
  };

  let held: void | boolean;
  try {
    held = await args.reserve();
  } catch {
    // The hold may have been written before the throw: give it back.
    await releaseOnce();
    return { kind: "failed", upstreamStatus: null };
  }
  if (held === false && args.holdSeconds !== null) return { kind: "no_hold" };
  try {
    const doFetch = args.fetchImpl ?? fetch;
    const response = await doFetch(GEMINI_AUTH_TOKENS_URL, {
      method: "POST",
      headers: { "x-goog-api-key": args.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(args.timeoutMs ?? MINT_TIMEOUT_MS),
    });
    if (!response.ok) {
      // Status only: the body is Google's text and may echo the request.
      await response.body?.cancel().catch(() => {});
      await releaseOnce();
      return { kind: "failed", upstreamStatus: response.status };
    }
    const data = await response.json().catch(() => null) as { name?: unknown } | null;
    const token = typeof data?.name === "string" ? data.name : "";
    if (!token) {
      await releaseOnce();
      return { kind: "failed", upstreamStatus: response.status };
    }
    return {
      kind: "ok",
      token,
      model: request.model,
      expireTime: request.expireTime,
      newSessionExpireTime: request.newSessionExpireTime,
      maxSessionSeconds,
    };
  } catch {
    await releaseOnce();
    return { kind: "failed", upstreamStatus: null };
  }
}
