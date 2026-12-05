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
});
