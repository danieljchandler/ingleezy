import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QuizChoiceCard } from "@/components/review/QuizChoiceCard";

const ttsVoices: Array<string | undefined> = [];
const playMock = vi.fn();

vi.mock("@/hooks/useAzureTTS", () => ({
  useAzureTTS: (opts: { text: string; voice?: string; skip?: boolean }) => {
    ttsVoices.push(opts.voice);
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

describe("QuizChoiceCard", () => {
  it("shows English target LTR, uses en-US-JennyNeural TTS, and grades Arabic meaning choice", () => {
    const onAnswer = vi.fn();
    const harness = renderWithProviders(
      <QuizChoiceCard
        format="meaning"
        id="card-1"
        english="market"
        arabic="السوق"
        pool={["البيت", "المدرسة", "الكتاب"]}
        context={{ english: "I went to the market", arabic: "ذهبت إلى السوق" }}
        onAnswer={onAnswer}
      />,
    );
    cleanup = harness.cleanup;

    expect(ttsVoices).toContain("en-US-JennyNeural");
    expect(screen.getByText("market")).toHaveAttribute("dir", "ltr");

    fireEvent.click(screen.getByRole("button", { name: /أظهر الجملة/ }));
    // The word is marked inside the sentence, so the text spans elements.
    const mark = document.querySelector("mark");
    expect(mark).toHaveTextContent("market");
    expect(mark?.parentElement).toHaveTextContent("I went to the market");

    fireEvent.click(screen.getByRole("radio", { name: "السوق" }));
    expect(onAnswer).toHaveBeenCalledWith({ correct: true, hintUsed: true });
  });

  it("plays audio automatically in listen mode and hides English text until answered", () => {
    const onAnswer = vi.fn();
    const harness = renderWithProviders(
      <QuizChoiceCard
        format="listen"
        id="card-2"
        english="apple"
        arabic="تفاحة"
        pool={["موزة", "برتقالة", "عنب"]}
        onAnswer={onAnswer}
      />,
    );
    cleanup = harness.cleanup;

    expect(playMock).toHaveBeenCalledWith("blob:apple");
    expect(screen.queryByText("apple")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "موزة" }));
    expect(onAnswer).toHaveBeenCalledWith({ correct: false, hintUsed: false });
    expect(screen.getByText("apple")).toBeInTheDocument();
  });
});
