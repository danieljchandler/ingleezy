import { describe, expect, it } from "vitest";
import { formatQuizLadderReport, reportQuizLadder, wilsonInterval, type LoggedQuizAnswer } from "./quizLadderReport";

describe("quizLadderReport", () => {
  it("computes Wilson bounds and summarizes on-ladder vs fallback answers", () => {
    const interval = wilsonInterval(85, 100);
    expect(interval.low).toBeGreaterThan(0.75);
    expect(interval.high).toBeLessThan(0.92);

    const rows: LoggedQuizAnswer[] = [
      {
        user_id: "u1",
        direction: "recognition",
        rating: "good",
        quiz_format: "cloze",
        quiz_step: 2,
        stability_before: 2,
        repetitions_before: 1,
        repetitions_after: 2,
      },
      {
        user_id: "u2",
        direction: "recognition",
        rating: "again",
        quiz_format: "listen",
        quiz_step: 2,
        stability_before: 2,
        repetitions_before: 1,
        repetitions_after: 1,
      },
    ];
    const report = reportQuizLadder(rows);
    expect(report.onLadder).toBe(1);
    expect(report.fallback).toBe(1);
    expect(formatQuizLadderReport(report)).toContain("1 on the ladder, 1 fallbacks");
  });

  it("handles edge cases and verdict branches (hold, raise, never-settles, unclear, too-few)", () => {
    expect(wilsonInterval(0, 0)).toEqual({ low: 0, high: 1 });

    const edgeRows: LoggedQuizAnswer[] = [
      { user_id: "u1", direction: "recognition", rating: null, quiz_format: "cloze", quiz_step: 2, stability_before: 2, repetitions_before: 1, repetitions_after: 2 },
      { user_id: "u1", direction: "recognition", rating: "good", quiz_format: "unknown-fmt", quiz_step: 2, stability_before: 2, repetitions_before: 1, repetitions_after: 2 },
      { user_id: "u1", direction: "recognition", rating: "good", quiz_format: "cloze", quiz_step: 99, stability_before: 2, repetitions_before: 1, repetitions_after: 2 },
      { user_id: "u1", direction: "recognition", rating: "good", quiz_format: "cloze", quiz_step: 4, stability_before: 0, repetitions_before: 0, repetitions_after: 1 },
      { user_id: "u2", direction: "recognition", rating: "again", quiz_format: "cloze-hint", quiz_step: 1, stability_before: null, repetitions_before: null, repetitions_after: 0 },
    ];
    const edgeReport = reportQuizLadder(edgeRows);
    expect(edgeReport.unrecorded).toBe(1);
    expect(edgeReport.unknown).toBe(2);
    expect(edgeReport.offLadder).toBe(1);

    // "hold" at step 2 (firstLookDays, current 1): 12 learners across bands all >= 95%
    const holdRows: LoggedQuizAnswer[] = Array.from({ length: 12 }, (_, i) => ({
      user_id: `h${i}`,
      direction: "recognition",
      rating: "good",
      quiz_format: "cloze",
      quiz_step: 2,
      stability_before: 1.1,
      repetitions_before: null,
      repetitions_after: 2,
    }));
    const holdReport = reportQuizLadder(holdRows, { minAnswers: 6, minBandAnswers: 4, minLearners: 3, maxPerLearner: 2 });
    expect(holdReport.thresholds.find((t) => t.name === "firstLookDays")?.verdict).toBe("hold");

    // "raise" at step 2: low band misses target, higher band clears target
    const raiseRows: LoggedQuizAnswer[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        user_id: `r${i % 6}`,
        direction: "recognition" as const,
        rating: "again",
        quiz_format: "cloze",
        quiz_step: 2,
        stability_before: 1.1,
        repetitions_before: 1,
        repetitions_after: 1,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        user_id: `r${i % 6}`,
        direction: "recognition" as const,
        rating: "good",
        quiz_format: "cloze",
        quiz_step: 2,
        stability_before: 1.6,
        repetitions_before: 1,
        repetitions_after: 2,
      })),
    ];
    const raiseReport = reportQuizLadder(raiseRows, { target: 0.9, minAnswers: 5, minBandAnswers: 5, minLearners: 3, maxPerLearner: 3 });
    expect(raiseReport.thresholds.find((t) => t.name === "firstLookDays")?.verdict).toBe("raise");

    // "never-settles" at step 6 (wordDays, to === null): all answers fail
    const neverRows: LoggedQuizAnswer[] = Array.from({ length: 12 }, (_, i) => ({
      user_id: `n${i % 4}`,
      direction: "recognition",
      rating: "again",
      quiz_format: "reply-choice",
      quiz_step: 6,
      stability_before: 35,
      repetitions_before: 5,
      repetitions_after: 5,
    }));
    const neverReport = reportQuizLadder(neverRows, { target: 0.9, minAnswers: 6, minBandAnswers: 4, minLearners: 3 });
    expect(neverReport.thresholds.find((t) => t.name === "wordDays")?.verdict).toBe("never-settles");

    // "unclear" at step 6: mixed accuracy so high Wilson bound >= target everywhere while raw accuracy < target
    const unclearRows: LoggedQuizAnswer[] = Array.from({ length: 8 }, (_, i) => ({
      user_id: `u${i % 4}`,
      direction: "recognition",
      rating: i < 5 ? "good" : "again",
      quiz_format: "reply-choice",
      quiz_step: 6,
      stability_before: 35,
      repetitions_before: 5,
      repetitions_after: 6,
    }));
    const unclearReport = reportQuizLadder(unclearRows, { target: 0.85, minAnswers: 6, minBandAnswers: 4, minLearners: 3 });
    expect(unclearReport.thresholds.find((t) => t.name === "wordDays")?.verdict).toBe("unclear");
    expect(formatQuizLadderReport(unclearReport)).toContain("step  6");
  });
});
