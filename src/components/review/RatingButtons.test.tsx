import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { RatingButtons } from "@/components/review/RatingButtons";

vi.mock("@/hooks/useReviewScheduleOptions", () => ({
  useReviewScheduleOptions: () => () => ({
    desiredRetention: 0.9,
    stabilityMultiplier: 1,
    weights: null,
  }),
}));

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("RatingButtons", () => {
  it("renders all four Arabic rating buttons and calls onRate", () => {
    const onRate = vi.fn();
    const harness = renderWithProviders(
      <RatingButtons onRate={onRate} stability={5} difficulty={5} intervalDays={3} repetitions={2} />,
    );
    cleanup = harness.cleanup;

    for (const label of ["من جديد", "صعب", "جيد", "سهل"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: /^جيد/ }));
    expect(onRate).toHaveBeenCalledWith("good");
  });

  it("invokes onBlocked instead of onRate when disabled with onBlocked", () => {
    const onRate = vi.fn();
    const onBlocked = vi.fn();
    const harness = renderWithProviders(
      <RatingButtons
        onRate={onRate}
        onBlocked={onBlocked}
        disabled
        stability={5}
        difficulty={5}
        intervalDays={3}
        repetitions={2}
      />,
    );
    cleanup = harness.cleanup;

    fireEvent.click(screen.getByRole("button", { name: /^جيد/ }));
    expect(onRate).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledTimes(1);
  });
});
