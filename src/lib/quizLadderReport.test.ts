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
});
