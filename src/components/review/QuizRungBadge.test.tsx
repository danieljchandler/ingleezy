import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QuizRungBadge } from "@/components/review/QuizRungBadge";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("QuizRungBadge", () => {
  it("renders step progress dots, label, and combo from 2 upward", () => {
    const harness = renderWithProviders(<QuizRungBadge step={4} label="استمع" combo={3} />);
    cleanup = harness.cleanup;

    expect(screen.getByRole("img", { name: "الخطوة 4 من 10: استمع" })).toBeInTheDocument();
    expect(screen.getByText("استمع")).toBeInTheDocument();
    expect(screen.getByLabelText("3 إجابات متتالية")).toBeInTheDocument();
  });

  it("hides combo badge below 2", () => {
    const harness = renderWithProviders(<QuizRungBadge step={1} label="نظرة أولى" combo={1} />);
    cleanup = harness.cleanup;
    expect(screen.queryByLabelText(/إجابات متتالية/)).not.toBeInTheDocument();
  });
});
