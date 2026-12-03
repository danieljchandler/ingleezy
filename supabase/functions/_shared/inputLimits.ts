/**
 * Size and shape limits for what a caller sends an edge function.
 *
 * The daily caps count *calls*; nothing counted what a call carried. A capped
 * endpoint that pastes an unbounded string into a prompt, a TTS request or an
 * edit-distance table is still an unbounded bill — one free account's 30 calls
 * a day can each carry a novel. These helpers are the one way the functions
 * bound their inputs, so a limit reads the same everywhere and a refusal comes
 * back as the same 413 shape the client can recognise.
 *
 * Two policies, chosen per field:
 *
 *   - `boundedText` REFUSES an oversize value (413). Use it where silently
 *     cutting the input would change the answer: a TTS line, a transcript to
 *     analyse, a reference sentence to score against.
 *   - `clampText` TRUNCATES. Use it for context that only steers a prompt —
 *     a topic, a guidance note, a chat turn — where the first N characters are
 *     what a real learner ever sends.
 *
 * Pure: no Deno APIs, no imports, so the Vitest suite exercises it directly.
 */

/** The three dialects the app supports. Anything else is not a valid request. */
export const DIALECTS = ["Gulf", "Egyptian", "Yemeni"] as const;
export type KnownDialect = (typeof DIALECTS)[number];

/** CEFR levels, for endpoints that put a level into a prompt. */
export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

export class InputTooLargeError extends Error {
  constructor(
    readonly field: string,
    readonly limit: number,
  ) {
    super(`${field} exceeds ${limit}`);
    this.name = "InputTooLargeError";
  }
}

/**
 * A string field, refused (not truncated) when longer than `max` characters.
 * Non-strings become "" so a missing field is the caller's own 400 to raise.
 */
export function boundedText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") return "";
  if (value.length > max) throw new InputTooLargeError(field, max);
  return value;
}

/** A string field cut to at most `max` characters. Non-strings become "". */
export function clampText(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

/** `value` if it is one of `allowed`, otherwise `fallback`. Case-sensitive. */
export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** An integer in [min, max]; anything unparseable becomes `fallback`. */
export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/**
 * An array cut to its first `max` entries (or `[]` for a non-array). Use
 * `boundedArray` instead where dropping entries would change the answer.
 */
export function clampArray<T = unknown>(value: unknown, max: number): T[] {
  return Array.isArray(value) ? (value.slice(0, max) as T[]) : [];
}

/** An array refused (413) when longer than `max`. Non-arrays become `[]`. */
export function boundedArray<T = unknown>(value: unknown, field: string, max: number): T[] {
  if (!Array.isArray(value)) return [];
  if (value.length > max) throw new InputTooLargeError(field, max);
  return value as T[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * A chat history reduced to its last `maxTurns` well-formed turns, each cut to
 * `maxChars`. Turns that are not `{ role: "user" | "assistant", content: string }`
 * or are empty are dropped — a client cannot smuggle a `system` turn in.
 */
export function lastTurns(messages: unknown, maxTurns: number, maxChars: number): ChatTurn[] {
  if (!Array.isArray(messages)) return [];
  const out: ChatTurn[] = [];
  for (const m of messages) {
    const role = (m as { role?: unknown })?.role;
    const content = (m as { content?: unknown })?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") continue;
    if (content.trim() === "") continue;
    out.push({ role, content: content.slice(0, maxChars) });
  }
  return out.slice(-maxTurns);
}

/** The 413 every function returns for an `InputTooLargeError`. */
export function inputTooLargeResponse(
  err: InputTooLargeError,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(
    JSON.stringify({ error: "input_too_large", field: err.field, limit: err.limit }),
    { status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}
