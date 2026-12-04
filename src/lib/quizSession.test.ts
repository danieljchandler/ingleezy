import { describe, expect, it } from "vitest";
import {
  bankAfterUndo,
  comboBonus,
  EMPTY_QUIZ_SESSION,
  nextComboMilestone,
  payComboBonus,
  quizAccuracy,
  recordQuizAnswer,
} from "./quizSession";

describe("quizSession", () => {
  it("tracks combo, accuracy, promotions, and demotions", () => {
    let s = EMPTY_QUIZ_SESSION;
    expect(quizAccuracy(s)).toBeNull();
    s = recordQuizAnswer(s, { correct: true, stepBefore: 1, stepAfter: 2 });
    s = recordQuizAnswer(s, { correct: true, stepBefore: 2, stepAfter: 2 });
    s = recordQuizAnswer(s, { correct: false, stepBefore: 3, stepAfter: 1 });
    expect(s).toEqual({
      answered: 3,
      correct: 2,
      combo: 0,
      bestCombo: 2,
      promotions: 1,
      demotions: 1,
    });
    expect(quizAccuracy(s)).toBeCloseTo(2 / 3);
  });

  it("pays combo milestones once across undo and replay", () => {
    expect(comboBonus(5)).toBe(10);
    expect(nextComboMilestone(5)).toBe(10);
    const first = payComboBonus(5, []);
    expect(first).toEqual({ bonus: 10, banked: [] });
    const banked = bankAfterUndo(first.banked, 5);
    expect(banked).toEqual([5]);
    const replayed = payComboBonus(5, banked);
    expect(replayed).toEqual({ bonus: null, banked: [] });

    expect(comboBonus(2)).toBeNull();
    expect(nextComboMilestone(25)).toBeNull();
    expect(payComboBonus(2, [5])).toEqual({ bonus: null, banked: [5] });
    expect(payComboBonus(10, [5])).toEqual({ bonus: 25, banked: [5] });
    expect(bankAfterUndo([5], null)).toEqual([5]);
    expect(bankAfterUndo([5], 5)).toEqual([5]);
  });
});
