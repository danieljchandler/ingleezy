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
// Verified 2026-11-30 against Google's docs (aistudio.google.com/docs/live-api/
// ephemeral-tokens, /api-reference/live, /live-api/session-management):
//   POST https://generativelanguage.googleapis.com/v1beta/auth_tokens, header
//   x-goog-api-key; body { uses, expireTime, newSessionExpireTime,
//   liveConnectConstraints: { model: "models/<id>", config: {...} } }; the
//   answer carries the token in `name`. `uses` defaults to 1; `expireTime`
//   defaults to 30 min and must be under 20 h; `newSessionExpireTime` defaults
//   to 60 s. UNVERIFIED: the guide's own example locks only `model`,
//   `sessionResumption` and `responseModalities`. That the other fields below
//   are locked too (rather than client-settable) is what the API reference's
//   `bidiGenerateContentSetup` rules imply but do not state for this body
//   shape; the first live call (plan step 7) must confirm it.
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
  voice: string;
  now: Date;
  /** The most the call may run: the hold, or the engine cap when nothing is held. */
  maxSessionSeconds: number;
}

const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * The `auth_tokens` request body. Ingleezy's tutor has no tools (Hikaya's
 * assistant does), so none are declared and the socket never sees a toolCall.
 */
export function buildGeminiTokenRequest(args: GeminiTokenRequestArgs) {
  const { instructions, voice, now, maxSessionSeconds } = args;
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
    liveConnectConstraints: {
      model: `models/${LIVE_VOICE_MODEL_IDS.GEMINI_LIVE}`,
      config: {
        responseModalities: ["AUDIO"],
        systemInstruction: { parts: [{ text: instructions }] },
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: {},
      },
    },
  };
  return {
    body,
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
 * without Google being asked, and any failure after the hold gives it back.
 * An unmetered caller (`holdSeconds` null) holds nothing and is never refused
 * for it. Never throws: a network error,
 * a timeout, a non-2xx answer and a malformed answer all come back as `failed`.
 */
export async function runGeminiLiveMint(args: RunGeminiMintArgs): Promise<GeminiMintResult> {
  if (!args.apiKey) return { kind: "no_key" };

  const maxSessionSeconds = args.holdSeconds === null
    ? GEMINI_LIVE_MAX_SESSION_SECONDS
    : Math.min(args.holdSeconds, GEMINI_LIVE_MAX_SESSION_SECONDS);
  const request = buildGeminiTokenRequest({
    instructions: args.instructions,
    voice: args.voice,
    now: args.now ?? new Date(),
    maxSessionSeconds,
  });

  const held = await args.reserve();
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
      await args.release();
      return { kind: "failed", upstreamStatus: response.status };
    }
    const data = await response.json().catch(() => null) as { name?: unknown } | null;
    const token = typeof data?.name === "string" ? data.name : "";
    if (!token) {
      await args.release();
      return { kind: "failed", upstreamStatus: response.status };
    }
    return {
      kind: "ok",
      token,
      model: LIVE_VOICE_MODEL_IDS.GEMINI_LIVE,
      expireTime: request.expireTime,
      newSessionExpireTime: request.newSessionExpireTime,
      maxSessionSeconds,
    };
  } catch {
    await args.release();
    return { kind: "failed", upstreamStatus: null };
  }
}
