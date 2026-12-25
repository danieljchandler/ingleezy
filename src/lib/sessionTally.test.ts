import { describe, expect, it } from "vitest";
import type { Rating } from "@/lib/spacedRepetition";
import { MAX_CARD_MS, recordAnswer, startTally, tallyTotals, undoAnswer, type SessionTally } from "./sessionTally";

const answer = (tally: SessionTally, key: string, rating: Rating, at: number) =>
  recordAnswer(tally, { key, english: key, arabic: `ar-${key}`, rating, at });

describe("sessionTally", () => {
  it("has no totals before the first answer", () => {
    expect(tallyTotals(startTally(0))).toBeNull();
  });

  it("counts answers, accuracy and time", () => {
    let tally = startTally(0);
    tally = answer(tally, "a", "good", 5_000);
    tally = answer(tally, "b", "again", 9_000);
    tally = answer(tally, "c", "hard", 12_000);
    tally = answer(tally, "b", "good", 20_000);
    expect(tallyTotals(tally)).toMatchObject({ cards: 4, accuracy: 0.75, timeMs: 20_000 });
  });

  it("lists a word missed twice once, latest miss first", () => {
    let tally = startTally(0);
    tally = answer(tally, "a", "again", 1);
    tally = answer(tally, "b", "again", 2);
    tally = answer(tally, "a", "again", 3);
    expect(tallyTotals(tally)?.watch.map((w) => w.key)).toEqual(["a", "b"]);
  });

  it("does not count a long pause as study time", () => {
    const tally = answer(startTally(0), "a", "good", 8 * 60 * 60_000);
    expect(tallyTotals(tally)?.timeMs).toBe(MAX_CARD_MS);
  });

  it("forgets the answer an undo takes back", () => {
    const tally = undoAnswer(answer(answer(startTally(0), "a", "good", 1), "b", "again", 2));
    expect(tallyTotals(tally)).toMatchObject({ cards: 1, accuracy: 1, watch: [] });
  });
});
