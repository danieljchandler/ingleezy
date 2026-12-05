import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QuizOptionsCard } from "@/components/review/QuizOptionsCard";

const ttsVoices: Array<string | undefined> = [];
const playMock = vi.fn();

vi.mock("@/hooks/useAzureTTS", () => ({
  useAzureTTS: (opts: { text: string; voice?: string; skip?: boolean }) => {
    if (!opts.skip) ttsVoices.push(opts.voice);
    return { ttsUrl: opts.skip ? null : `blob:${opts.text}`, isLoading: false, regenerate: vi.fn() };
  },
}));

vi.mock("@/hooks/useAudioPlayer", () => ({
  useAudioPlayer: () => ({ isPlaying: false, play: playMock, stop: vi.fn() }),
}));

let cleanup: (() => void) | undefined;
beforeEach(() => {
  ttsVoices.length = 0;
  playMock.mockReset();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("QuizOptionsCard", () => {
  it("renders picture-choice with English prompt and image options", () => {
    const onAnswer = vi.fn();
    const harness = renderWithProviders(
      <QuizOptionsCard
        id="pic-1"
        format="picture-choice"
        prompt={{ english: "book", arabic: "كتاب" }}
        answerKey="k1"
        options={[
          { key: "k1", english: "book", arabic: "كتاب", imageUrl: "/book.png" },
          { key: "k2", english: "pen", arabic: "قلم", imageUrl: "/pen.png" },
        ]}
        onAnswer={onAnswer}
      />,
    );
    cleanup = harness.cleanup;

    expect(screen.getByText("book")).toHaveAttribute("dir", "ltr");
    expect(ttsVoices).toContain("en-US-JennyNeural");
    fireEvent.click(screen.getByRole("radio", { name: "كتاب" }));
    expect(onAnswer).toHaveBeenCalledWith({ correct: true, hintUsed: false });
  });

  it("renders word-choice with Arabic prompt and English options with audio", () => {
    const onAnswer = vi.fn();
    const harness = renderWithProviders(
      <QuizOptionsCard
        id="wc-1"
        format="word-choice"
        prompt={{ arabic: "كتاب", english: "book" }}
        answerKey="k1"
        options={[
          { key: "k1", english: "book", arabic: "كتاب" },
          { key: "k2", english: "door", arabic: "باب" },
        ]}
        onAnswer={onAnswer}
      />,
    );
    cleanup = harness.cleanup;

    expect(screen.getByText("كتاب")).toBeInTheDocument();
    expect(screen.getByText("book")).toHaveAttribute("dir", "ltr");
    fireEvent.click(screen.getByRole("button", { name: "استمع إلى door" }));
    expect(playMock).toHaveBeenCalledWith("blob:door");

    fireEvent.click(screen.getByRole("radio", { name: "door" }));
    expect(onAnswer).toHaveBeenCalledWith({ correct: false, hintUsed: false });
  });
});
