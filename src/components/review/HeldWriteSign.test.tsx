import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { HeldWriteSign } from "@/components/review/HeldWriteSign";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("HeldWriteSign", () => {
  it("renders an accessible status message", () => {
    const harness = renderWithProviders(<HeldWriteSign />);
    cleanup = harness.cleanup;
    expect(screen.getByRole("status")).toHaveTextContent("سيتم الحفظ عند عودة الاتصال");
  });

  it("says how many answers are held when it knows", () => {
    const harness = renderWithProviders(<HeldWriteSign count={3} />);
    cleanup = harness.cleanup;
    expect(screen.getByRole("status")).toHaveTextContent("3 إجابات محفوظة على جهازك، وتُرسل عند عودة الاتصال");
  });
});
