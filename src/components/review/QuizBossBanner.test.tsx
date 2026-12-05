import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QuizBossBanner } from "@/components/review/QuizBossBanner";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("QuizBossBanner", () => {
  it("hides memory hook until requested or answered", () => {
    const onOpenHook = vi.fn();
    const harness = renderWithProviders(
      <QuizBossBanner
        lapses={4}
        mnemonic="تذكّر كلمة book مثل كتاب"
        answered={false}
        hookOpen={false}
        onOpenHook={onOpenHook}
      />,
    );
    cleanup = harness.cleanup;

    expect(screen.getByRole("region", { name: "بطاقة التحدي" })).toBeInTheDocument();
    expect(screen.queryByText("تذكّر كلمة book مثل كتاب")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /أظهر تلميح التذكّر/ }));
    expect(onOpenHook).toHaveBeenCalledTimes(1);
  });

  it("reveals memory hook once answered", () => {
    const harness = renderWithProviders(
      <QuizBossBanner
        lapses={2}
        mnemonic="تلميح"
        answered
        hookOpen={false}
        onOpenHook={vi.fn()}
      />,
    );
    cleanup = harness.cleanup;
    expect(screen.getByText("تلميح")).toBeInTheDocument();
  });
});
