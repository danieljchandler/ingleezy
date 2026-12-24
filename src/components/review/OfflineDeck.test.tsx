import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { OfflineDeck } from "@/components/review/OfflineDeck";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("OfflineDeck", () => {
  it("renders offline status and navigates home", () => {
    const onHome = vi.fn();
    const harness = renderWithProviders(<OfflineDeck onHome={onHome} />);
    cleanup = harness.cleanup;

    expect(screen.getByRole("status")).toHaveTextContent("أنت غير متصل بالإنترنت");
    fireEvent.click(screen.getByRole("button", { name: "العودة إلى الرئيسية" }));
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});
