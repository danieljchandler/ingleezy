import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { LightningRound } from "@/components/review/LightningRound";
import type { QuizItem } from "@/components/review/QuizCardFrame";
import type { LightningWord } from "@/lib/quizLightningRound";

vi.mock("@/hooks/useAzureTTS", () => ({
  useAzureTTS: () => ({ ttsUrl: null, isLoading: false, regenerate: vi.fn() }),
}));

vi.mock("@/hooks/useAudioPlayer", () => ({
  useAudioPlayer: () => ({ isPlaying: false, play: vi.fn(), stop: vi.fn() }),
}));

let cleanup: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
});

const WORDS: LightningWord<QuizItem>[] = [
  {
    id: "w1",
    format: "meaning",
    item: { id: "w1", arabic: "كتاب", english: "book", direction: "recognition", memory: { stability: 1, repetitions: 1 } },
  },
  {
    id: "w2",
    format: "meaning",
    item: { id: "w2", arabic: "قلم", english: "pen", direction: "recognition", memory: { stability: 1, repetitions: 1 } },
  },
  {
    id: "w3",
    format: "meaning",
    item: { id: "w3", arabic: "باب", english: "door", direction: "recognition", memory: { stability: 1, repetitions: 1 } },
  },
];

const POOL = [{ arabic: "نافذة", english: "window" }];

describe("LightningRound", () => {
  it("stays hidden when fewer than 3 qualifying words exist", () => {
    const harness = renderWithProviders(<LightningRound words={WORDS.slice(0, 2)} pool={POOL} />);
    cleanup = harness.cleanup;
    expect(screen.queryByText("جولة سريعة")).not.toBeInTheDocument();
  });

  it("offers and starts a 60s lightning round and advances after answers", () => {
    const harness = renderWithProviders(<LightningRound words={WORDS} pool={POOL} />);
    cleanup = harness.cleanup;

    fireEvent.click(screen.getByRole("button", { name: /ابدأ/ }));
    expect(screen.getByTestId("lightning-round")).toBeInTheDocument();

    const firstArabic = WORDS.find((w) => screen.queryByText(w.item.english))!.item.arabic;
    fireEvent.click(screen.getByRole("radio", { name: firstArabic }));

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });
});
