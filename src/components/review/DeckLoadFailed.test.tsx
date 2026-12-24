import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { DeckLoadFailed } from "@/components/review/DeckLoadFailed";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("DeckLoadFailed", () => {
  it("renders alert and triggers retry and home callbacks", () => {
    const onRetry = vi.fn();
    const onHome = vi.fn();
    const harness = renderWithProviders(<DeckLoadFailed onRetry={onRetry} onHome={onHome} />);
    cleanup = harness.cleanup;

    expect(screen.getByRole("alert")).toHaveTextContent("لم تتحمّل مراجعاتك");
    fireEvent.click(screen.getByRole("button", { name: "أعد المحاولة" }));
    fireEvent.click(screen.getByRole("button", { name: "العودة إلى الرئيسية" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});
