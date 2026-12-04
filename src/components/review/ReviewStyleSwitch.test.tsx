import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { ReviewStyleSwitch } from "@/components/review/ReviewStyleSwitch";

const setStyle = vi.fn();
let currentStyle: "flashcards" | "quiz" = "flashcards";

vi.mock("@/hooks/useReviewStyle", () => ({
  useReviewStyle: () => ({ style: currentStyle, setStyle }),
}));

let cleanup: (() => void) | undefined;
beforeEach(() => {
  currentStyle = "flashcards";
  setStyle.mockReset();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("ReviewStyleSwitch", () => {
  it("marks flashcards checked and calls setStyle('quiz') when quiz is clicked", () => {
    const harness = renderWithProviders(<ReviewStyleSwitch />);
    cleanup = harness.cleanup;

    expect(screen.getByRole("radio", { name: "بطاقات" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "اختبار" })).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("radio", { name: "اختبار" }));
    expect(setStyle).toHaveBeenCalledWith("quiz");
  });
});
