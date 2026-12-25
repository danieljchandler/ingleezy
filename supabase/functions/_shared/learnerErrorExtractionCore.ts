/**
 * What makes an error in a conversation worth keeping.
 *
 * The scoring functions mark an attempt against a known answer. A conversation
 * has none, so a model reads the learner's turns, and this file decides which
 * of its findings are believed: the learner must really have said it, the fix
 * must really differ, and a call's transcript is never held against anyone's
 * spelling. A made-up mistake would come back in the drill as theirs.
 *
 * Pure: no I/O, so Vitest exercises it directly.
 */
import { normalizeEnglish } from "./englishMatch.ts";

export type ConversationSource = "conversation" | "voice";

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ConversationError {
  said: string;
  correct: string;
  kind: string;
  why: string;
}

export const MAX_CONVERSATION_ERRORS = 5;
/** Less than this is "yes" and "I am fine": nothing to correct, so nothing is sent. */
export const MIN_LEARNER_WORDS = 6;
const MAX_WORDS = 14;

/** Kinds the Mistakes page can name. The last is about writing, so a call never yields it. */
export const CONVERSATION_KINDS = [
  "article", "preposition", "verb_tense", "word_order", "wrong_word", "omission", "insertion", "grammar", "spelling",
] as const;

const tidy = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
const count = (text: string): number => (text ? text.split(" ").length : 0);

/** English words the learner said across the turns: below a few there is nothing to learn from. */
export function learnerWordCount(turns: readonly ConversationTurn[]): number {
  return turns
    .filter((turn) => turn.role === "user")
    .reduce((sum, turn) => sum + (turn.content.match(/[A-Za-z][A-Za-z'’-]*/g)?.length ?? 0), 0);
}

export function normalizeConversationErrors(
  output: unknown,
  turns: readonly ConversationTurn[],
  source: ConversationSource,
): ConversationError[] {
  const list = (output as { errors?: unknown } | null)?.errors;
  if (!Array.isArray(list)) return [];
  const spoken = turns.filter((turn) => turn.role === "user").map((turn) => ` ${normalizeEnglish(turn.content)} `);
  const seen = new Set<string>();
  const out: ConversationError[] = [];
  for (const raw of list) {
    if (out.length >= MAX_CONVERSATION_ERRORS) break;
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const said = tidy(row.said);
    const correct = tidy(row.correct);
    const why = tidy(row.why_ar).slice(0, 300);
    const saidKey = normalizeEnglish(said);
    const correctKey = normalizeEnglish(correct);
    if (!saidKey || !/[a-z]/.test(correctKey) || /[\u0621-\u064A]/.test(correct)) continue;
    // Case and punctuation apart, the two must differ: neither is heard, and in a chat neither matters.
    if (saidKey === correctKey || seen.has(correctKey)) continue;
    if (count(said) > MAX_WORDS || count(correct) > MAX_WORDS) continue;
    if (!spoken.some((turn) => turn.includes(` ${saidKey} `))) continue;
    const kind = (CONVERSATION_KINDS as readonly string[]).includes(tidy(row.kind)) ? tidy(row.kind) : "other";
    if (kind === "spelling" && source === "voice") continue;
    seen.add(correctKey);
    out.push({ said, correct, kind, why: /[\u0621-\u064A]/.test(why) ? why : "" });
  }
  return out;
}
