import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { EndOfListCheck } from "@/components/review/EndOfListCheck";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("EndOfListCheck", () => {
  it("shows failed alert with retry and home actions", () => {
    const onRetry = vi.fn();
    const onHome = vi.fn();
    const harness = renderWithProviders(
      <EndOfListCheck stillChecking={false} failed online kept="تقييماتك محفوظة." onRetry={onRetry} onHome={onHome} />,
    );
    cleanup = harness.cleanup;

    expect(screen.getByRole("alert")).toHaveTextContent("تعذّر التحقق من وجود بطاقات أخرى");
    fireEvent.click(screen.getByRole("button", { name: "أعد المحاولة" }));
    fireEvent.click(screen.getByRole("button", { name: "العودة إلى الرئيسية" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it("shows offline note when stillChecking and offline", () => {
    const harness = renderWithProviders(
      <EndOfListCheck stillChecking online={false} kept="تقييماتك محفوظة." onHome={vi.fn()} />,
    );
    cleanup = harness.cleanup;
    expect(screen.getByRole("status")).toHaveTextContent("أنت غير متصل بالإنترنت.");
  });
});
