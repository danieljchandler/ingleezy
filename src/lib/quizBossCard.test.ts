import { describe, expect, it } from "vitest";
import { bossBeaten, bossFor, canBeBoss, pickBoss, withBossFirst } from "./quizBossCard";

describe("quizBossCard", () => {
  it("picks the recognition leech with the most lapses and puts it first", () => {
    const cards = [
      { id: "a", isLeech: false, lapses: 10, direction: "recognition" as const },
      { id: "b", isLeech: true, lapses: 9, direction: "production" as const },
      { id: "c", isLeech: true, lapses: 6, direction: "recognition" as const },
      { id: "d", isLeech: true, lapses: 8, direction: "recognition" as const },
    ];
    expect(canBeBoss(cards[1])).toBe(false);
    expect(pickBoss(cards, (c) => c)).toBe(3);
    expect(withBossFirst(cards, (c) => c).map((c) => c.id)).toEqual(["d", "a", "b", "c"]);
  });

  it("opens only on the first card before any answer and never on relearn", () => {
    const card = { isLeech: true, lapses: 7, direction: "recognition" as const, mnemonic: "hook" };
    expect(bossFor({ answered: 0, position: 0, relearn: false, tracking: true, card })).toEqual({
      lapses: 7,
      mnemonic: "hook",
      pictureUrl: null,
    });
    expect(bossFor({ answered: 1, position: 0, relearn: false, tracking: true, card })).toBeNull();
    expect(bossFor({ answered: 0, position: 0, relearn: true, tracking: true, card })).toBeNull();
    expect(bossFor({ answered: 0, position: 0, relearn: false, tracking: false, card })).toBeNull();
    expect(bossBeaten({ correct: true, item: { boss: { lapses: 7 } } })).toBe(true);
    expect(bossBeaten({ correct: false, item: { boss: { lapses: 7 } } })).toBe(false);
  });
});
