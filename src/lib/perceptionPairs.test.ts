import { describe, expect, it } from "vitest";
import {
  addRound, buildRound, CONTRASTS, MINUTES_PER_CONTRAST, nextContrast, practisedSeconds, RECHECK_AFTER_DAYS,
  ROUND_SIZE, statusOf, VOICES, type ContrastProgress,
} from "./perceptionPairs";

const NOW = new Date("2026-12-24T10:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const row = (over: Partial<ContrastProgress> = {}): ContrastProgress => ({
  contrast_id: "p-b", attempts: 20, correct: 15, seconds: 120, completed_at: null,
  resurfaced_at: null, resurface_attempts: 0, resurface_correct: 0, ...over,
});

describe("the word lists", () => {
  it("has no word twice in a contrast, and never a word against itself", () => {
    for (const c of CONTRASTS) {
      const words = c.pairs.flat().map((w) => w.toLowerCase());
      expect(new Set(words).size, c.id).toBe(words.length);
      expect(c.pairs.length, c.id).toBeGreaterThanOrEqual(8);
    }
  });

  it("gives every contrast its own id", () => {
    expect(new Set(CONTRASTS.map((c) => c.id)).size).toBe(CONTRASTS.length);
  });
});

describe("buildRound", () => {
  it("splits the answers evenly and uses every voice", () => {
    for (const contrast of CONTRASTS) {
      const round = buildRound(contrast);
      expect(round).toHaveLength(ROUND_SIZE);
      expect(round.filter((i) => i.answer === 1)).toHaveLength(ROUND_SIZE / 2);
      expect(new Set(round.map((i) => i.voice)).size).toBe(VOICES.length);
    }
  });

  it("uses up a short list before repeating it", () => {
    const short = CONTRASTS.find((c) => c.pairs.length < ROUND_SIZE)!;
    const firsts = buildRound(short).slice(0, short.pairs.length).map((i) => i.pair[0]);
    expect(new Set(firsts).size).toBe(short.pairs.length);
  });
});

describe("progress", () => {
  const round = { contrastId: "p-b", attempts: 10, correct: 9, seconds: 50 };

  it("adds a round to what is there", () => {
    expect(addRound(undefined, round, NOW)).toMatchObject({ contrast_id: "p-b", attempts: 10, correct: 9, seconds: 50, completed_at: null });
    expect(addRound(row(), round, NOW)).toMatchObject({ attempts: 30, correct: 24, seconds: 170 });
  });

  it("finishes on time spent, or on being nearly always right", () => {
    const almost = row({ seconds: MINUTES_PER_CONTRAST * 60 - 50 });
    expect(addRound(almost, round, NOW).completed_at).toBe(NOW.toISOString());
    const sure = row({ attempts: 50, correct: 50 });
    expect(addRound(sure, round, NOW).completed_at).toBe(NOW.toISOString());
    expect(addRound(row({ attempts: 50, correct: 40 }), round, NOW).completed_at).toBeNull();
  });

  it("keeps the day it was finished", () => {
    const done = row({ completed_at: daysAgo(3), seconds: 9000 });
    expect(addRound(done, round, NOW).completed_at).toBe(done.completed_at);
  });

  it("asks for one check later, and keeps that check's figures apart", () => {
    const done = row({ completed_at: daysAgo(RECHECK_AFTER_DAYS + 1) });
    expect(statusOf(done, NOW).recheck).toBe(true);
    expect(statusOf(row({ completed_at: daysAgo(2) }), NOW).recheck).toBe(false);
    const checked = addRound(done, round, NOW);
    expect(checked).toMatchObject({ attempts: 20, correct: 15, resurface_attempts: 10, resurface_correct: 9 });
    expect(statusOf(checked, NOW).recheck).toBe(false);
  });

  it("opens on a due check, then on the first pair not finished", () => {
    const [first, second, third] = CONTRASTS;
    expect(nextContrast({}, NOW)).toBe(first);
    const rows = { [first.id]: row({ completed_at: daysAgo(1) }) };
    expect(nextContrast(rows, NOW)).toBe(second);
    expect(nextContrast({ ...rows, [third.id]: row({ completed_at: daysAgo(90) }) }, NOW)).toBe(third);
    expect(nextContrast(Object.fromEntries(CONTRASTS.map((c) => [c.id, row({ completed_at: daysAgo(1) })])), NOW)).toBeUndefined();
  });

  it("does not count time away from the page", () => {
    expect(practisedSeconds(65_000, 10)).toBe(65);
    expect(practisedSeconds(3_600_000, 10)).toBe(200);
  });
});
