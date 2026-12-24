import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { EMPTY_QUIZ_SESSION } from "@/lib/quizSession";
import { QuizSessionSummary } from "@/components/review/QuizSessionSummary";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("QuizSessionSummary", () => {
  it("renders nothing when no cards were answered", () => {
    const harness = renderWithProviders(<QuizSessionSummary stats={EMPTY_QUIZ_SESSION} />);
    cleanup = harness.cleanup;
    expect(screen.queryByRole("list", { name: "ملخص جلسة الاختبار" })).not.toBeInTheDocument();
  });

  it("renders the best combo, promotions, and demotions", () => {
    const harness = renderWithProviders(
      <QuizSessionSummary
        stats={{ answered: 4, correct: 3, combo: 2, bestCombo: 3, promotions: 2, demotions: 1 }}
      />,
    );
    cleanup = harness.cleanup;
    // Accuracy is SessionSummary's: one figure, for both review styles.
    expect(screen.queryByText("إجابات صحيحة")).not.toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("أطول سلسلة")).toBeInTheDocument();
    expect(screen.getByText("ارتقت")).toBeInTheDocument();
    expect(screen.getByText("تراجعت")).toBeInTheDocument();
  });
});
