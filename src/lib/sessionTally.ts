import type { Rating } from "@/lib/spacedRepetition";

/** One answered card, kept for the end-of-session summary. Nothing here is stored. */
export interface TallyEntry {
  /** Identifies the card, so a word missed twice is listed once. */
  key: string;
  english: string;
  arabic: string;
  rating: Rating;
  /** When it was answered (ms). */
  at: number;
}

export interface SessionTally {
  startedAt: number;
  entries: readonly TallyEntry[];
}

export interface WatchWord {
  key: string;
  english: string;
  arabic: string;
}

export interface SessionTotals {
  /** Answers given. A card that came back and was answered again counts again. */
  cards: number;
  /** Share of answers that were not "again", 0 to 1. */
  accuracy: number;
  /** Time spent, in ms, leaving out long pauses. */
  timeMs: number;
  /** Words missed at least once, latest miss first. */
  watch: WatchWord[];
}

/**
 * The longest one card may count for. A phone left on the table overnight is
 * not an eight-hour session, and a time nobody believes is worse than none.
 */
export const MAX_CARD_MS = 2 * 60_000;

export const startTally = (now: number = Date.now()): SessionTally => ({ startedAt: now, entries: [] });

export const recordAnswer = (tally: SessionTally, entry: TallyEntry): SessionTally => ({
  ...tally,
  entries: [...tally.entries, entry],
});

/** Take back the latest answer, as Undo does. */
export const undoAnswer = (tally: SessionTally): SessionTally => ({
  ...tally,
  entries: tally.entries.slice(0, -1),
});

export function tallyTotals(tally: SessionTally): SessionTotals | null {
  const { entries } = tally;
  if (entries.length === 0) return null;

  let previous = tally.startedAt;
  let timeMs = 0;
  for (const { at } of entries) {
    timeMs += Math.min(MAX_CARD_MS, Math.max(0, at - previous));
    previous = at;
  }

  const missed = entries.filter((entry) => entry.rating === "again");
  const watch: WatchWord[] = [];
  for (const { key, english, arabic } of [...missed].reverse()) {
    if (!watch.some((word) => word.key === key)) watch.push({ key, english, arabic });
  }

  return {
    cards: entries.length,
    accuracy: (entries.length - missed.length) / entries.length,
    timeMs,
    watch,
  };
}
