import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QuizCardFrame, type QuizItem } from "@/components/review/QuizCardFrame";

vi.mock("@/hooks/useAzureTTS", () => ({
  useAzureTTS: () => ({ ttsUrl: null, isLoading: false, regenerate: vi.fn() }),
}));

vi.mock("@/hooks/useAudioPlayer", () => ({
  useAudioPlayer: () => ({ isPlaying: false, play: vi.fn(), stop: vi.fn() }),
}));

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const POOL = [
  { arabic: "بيت", english: "house" },
  { arabic: "قلم", english: "pen" },
  { arabic: "باب", english: "door" },
];

const ITEM: QuizItem = {
  id: "w-1",
  arabic: "كتاب",
  english: "book",
  direction: "recognition",
  memory: { stability: 0, repetitions: 0 },
};

describe("QuizCardFrame", () => {
  it("falls back to renderFlashcard when the pool has fewer than 3 distractors", () => {
    const harness = renderWithProviders(
      <QuizCardFrame
        item={ITEM}
        pool={POOL.slice(0, 1)}
        onGraded={vi.fn()}
        renderFlashcard={() => <div data-testid="fallback-flashcard">flashcard</div>}
      />,
    );
    cleanup = harness.cleanup;
    expect(screen.getByTestId("fallback-flashcard")).toBeInTheDocument();
  });

  it("renders meaning step 1 when no sentence exists, grades Good on right answer, and calls onGraded on Continue", () => {
    const onGraded = vi.fn();
    const harness = renderWithProviders(
      <QuizCardFrame
        item={ITEM}
        pool={POOL}
        onGraded={onGraded}
        renderFlashcard={() => <div>flashcard</div>}
      />,
    );
    cleanup = harness.cleanup;

    expect(screen.getByText("book")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "كتاب" }));
    fireEvent.click(screen.getByRole("button", { name: /متابعة/ }));

    expect(onGraded).toHaveBeenCalledWith(
      expect.objectContaining({
        rating: "good",
        correct: true,
        format: "meaning",
        step: 1,
        askedStep: 1,
      }),
    );
  });

  it("asks a boss card at step 1 while preserving cardRung.step", () => {
    const onGraded = vi.fn();
    const harness = renderWithProviders(
      <QuizCardFrame
        item={{
          ...ITEM,
          memory: { stability: 10, repetitions: 4 },
          boss: { lapses: 5, mnemonic: "تلميح مهم" },
        }}
        pool={POOL}
        onGraded={onGraded}
        renderFlashcard={() => <div>flashcard</div>}
      />,
    );
    cleanup = harness.cleanup;

    expect(screen.getByRole("region", { name: "بطاقة التحدي" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "بيت" }));
    fireEvent.click(screen.getByRole("button", { name: /متابعة/ }));

    expect(onGraded).toHaveBeenCalledWith(
      expect.objectContaining({
        rating: "again",
        correct: false,
        askedStep: 1,
        step: 4,
      }),
    );
  });

  it("resets choice state cleanly when the exact same card is immediately replayed from relearn", () => {
    const onGraded = vi.fn();
    const harness = renderWithProviders(
      <QuizCardFrame
        item={ITEM}
        pool={POOL}
        onGraded={onGraded}
        renderFlashcard={() => <div>flashcard</div>}
      />,
    );
    cleanup = harness.cleanup;

    fireEvent.click(screen.getByRole("radio", { name: "بيت" }));
    fireEvent.click(screen.getByRole("button", { name: /متابعة/ }));
    expect(onGraded).toHaveBeenCalledTimes(1);

    // Same item.id / direction / boss immediately re-served (e.g. 1-card deck replay)
    expect(screen.queryByRole("button", { name: /متابعة/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "كتاب" })).toBeEnabled();
  });
});
