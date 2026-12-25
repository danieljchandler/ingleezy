import { normalizeArabic } from "../../supabase/functions/_shared/msaLeakDetector";
import { arCount } from "@/lib/strings";

/**
 * What My Words asks of a saved card: does it match the search, what state is
 * it in, where does it sort. Pure, so the page only draws the answers.
 */

/** The schedule columns every saved word carries; phrases have the first four. */
export interface ScheduledCard {
  next_review_at: string;
  repetitions: number;
  lapses?: number | null;
  is_leech?: boolean | null;
  interval_days: number;
  difficulty: number;
  created_at: string;
  word_english: string;
  /** The say-it card, once it has been unlocked. */
  production_next_review_at?: string | null;
}

/** Forgotten this many times, a word counts as hard even before it is a leech. */
export const HARD_LAPSES = 3;
/** An interval of three weeks is the usual line for a card that has stuck. */
export const KNOWN_DAYS = 21;

export type CardState = "due" | "new" | "hard" | "known";

export function isDue(card: Pick<ScheduledCard, "next_review_at" | "production_next_review_at">, now: number = Date.now()): boolean {
  if (new Date(card.next_review_at).getTime() <= now) return true;
  return !!card.production_next_review_at && new Date(card.production_next_review_at).getTime() <= now;
}

/** Whether a card is in a state. States overlap: a hard word can be due. */
export function hasState(card: ScheduledCard, state: CardState, now: number = Date.now()): boolean {
  switch (state) {
    case "due":
      return isDue(card, now);
    case "new":
      return card.repetitions === 0;
    case "hard":
      return !!card.is_leech || (card.lapses ?? 0) >= HARD_LAPSES;
    case "known":
      return card.interval_days >= KNOWN_DAYS;
  }
}

export type SavedSort = "newest" | "alphabet" | "due" | "hardest";

const COMPARE: Record<SavedSort, (a: ScheduledCard, b: ScheduledCard) => number> = {
  newest: (a, b) => b.created_at.localeCompare(a.created_at),
  alphabet: (a, b) => a.word_english.localeCompare(b.word_english, "en", { sensitivity: "base" }),
  due: (a, b) => new Date(a.next_review_at).getTime() - new Date(b.next_review_at).getTime(),
  hardest: (a, b) => (b.lapses ?? 0) - (a.lapses ?? 0) || b.difficulty - a.difficulty,
};

export function sortSaved<T extends ScheduledCard>(cards: readonly T[], sort: SavedSort): T[] {
  return [...cards].sort(COMPARE[sort]);
}

/**
 * Whether a saved card matches the search box.
 *
 * Arabic is compared folded (vowel marks, hamza seats, ى/ة), because what a
 * learner types rarely has the marks the saved form does. English is compared
 * without case. Any part of any text counts.
 */
export function matchesSearch(query: string, texts: readonly (string | null | undefined)[]): boolean {
  const plain = query.trim().toLowerCase();
  if (!plain) return true;
  const folded = normalizeArabic(plain);
  return texts.some((text) => {
    if (!text) return false;
    return text.toLowerCase().includes(plain) || (!!folded && normalizeArabic(text).includes(folded));
  });
}

/** "سفر, عمل، food" as tags: split on either comma, trimmed, without a leading # or repeats. */
export function parseTags(text: string): string[] {
  const tags = text
    .split(/[,،\n]/)
    .map((tag) => tag.trim().replace(/^#+/, "").trim())
    .filter(Boolean);
  return [...new Set(tags)];
}

/** Has any Latin letter: what an English word needs. */
export function hasLatinLetters(text: string): boolean {
  return /[a-z]/i.test(text);
}

/** When a card comes back, in words. */
export function nextReviewLabel(card: Pick<ScheduledCard, "next_review_at" | "production_next_review_at">, now: number = Date.now()): string {
  if (isDue(card, now)) return "مستحقة للمراجعة الآن";
  const times = [card.next_review_at, card.production_next_review_at]
    .filter((at): at is string => !!at)
    .map((at) => new Date(at).getTime());
  const hours = Math.max(1, Math.ceil((Math.min(...times) - now) / 3_600_000));
  if (hours < 24) return "المراجعة القادمة خلال يوم";
  const days = Math.round(hours / 24);
  return `المراجعة القادمة بعد ${arCount(days, { one: "يوم واحد", two: "يومين", few: "أيام", many: "يوماً" })}`;
}

/** Where a saved moment opens: the clip, at the second the line starts. */
export function momentPath(videoId: string, startMs: number | null | undefined): string {
  return startMs ? `/discover/${videoId}?t=${Math.floor(startMs / 1000)}` : `/discover/${videoId}`;
}
