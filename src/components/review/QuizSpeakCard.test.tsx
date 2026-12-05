import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QuizSpeakCard } from "@/components/review/QuizSpeakCard";

const invokeMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
    },
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}));

vi.mock("@/hooks/useAzureTTS", () => ({
  useAzureTTS: (opts: { text: string; skip?: boolean }) => ({
    ttsUrl: opts.skip ? null : `blob:${opts.text}`,
    isLoading: false,
    regenerate: vi.fn(),
  }),
}));

vi.mock("@/hooks/useAudioPlayer", () => ({
  useAudioPlayer: () => ({ isPlaying: false, play: vi.fn(), stop: vi.fn() }),
}));

let cleanup: (() => void) | undefined;

class MockMediaRecorder {
  state: "inactive" | "recording" = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue({ data: { text: "market" }, error: null });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })),
    },
  });
  vi.stubGlobal("MediaRecorder", MockMediaRecorder);
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
});

describe("QuizSpeakCard", () => {
  it("invokes deepgram-transcribe with language=en (never munsit-transcribe) and scores English similarity", async () => {
    const onResult = vi.fn();
    const harness = renderWithProviders(
      <QuizSpeakCard
        format="speak"
        id="sp-1"
        arabic="السوق"
        english="market"
        onResult={onResult}
        onUnavailable={vi.fn()}
      />,
    );
    cleanup = harness.cleanup;

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ابدأ التسجيل" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "أوقف التسجيل" }));
    });

    await waitFor(() => expect(onResult).toHaveBeenCalled());
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[0][0]).toBe("deepgram-transcribe");
    const formData = (invokeMock.mock.calls[0][1] as { body: FormData }).body;
    expect(formData.get("language")).toBe("en");

    expect(onResult).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "speech",
        score: 100,
        similarity: 1,
        recognized: "market",
      }),
    );
    expect(screen.getByText("market", { selector: "p.font-english.text-lg" })).toHaveAttribute("dir", "ltr");
  });

  it("lets learner fall back to flashcard via onUnavailable", () => {
    const onUnavailable = vi.fn();
    const harness = renderWithProviders(
      <QuizSpeakCard
        format="speak"
        id="sp-2"
        arabic="كتاب"
        english="book"
        onResult={vi.fn()}
        onUnavailable={onUnavailable}
      />,
    );
    cleanup = harness.cleanup;

    fireEvent.click(screen.getByRole("button", { name: /قيّم بالبطاقة/ }));
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it("cancels in-flight transcription and ignores late ASR results if unmounted", async () => {
    let resolveInvoke!: (v: unknown) => void;
    invokeMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInvoke = resolve;
        }),
    );

    const onResult = vi.fn();
    const harness = renderWithProviders(
      <QuizSpeakCard
        format="speak"
        id="sp-3"
        arabic="كتاب"
        english="book"
        onResult={onResult}
        onUnavailable={vi.fn()}
      />,
    );

    cleanup = harness.cleanup;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ابدأ التسجيل" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "أوقف التسجيل" }));
    });

    harness.unmount();

    await act(async () => {
      resolveInvoke({ data: { text: "book" }, error: null });
    });

    expect(onResult).not.toHaveBeenCalled();
  });

  it("calls onRetry when the learner retries a speech take", async () => {
    const onRetry = vi.fn();
    const harness = renderWithProviders(
      <QuizSpeakCard
        format="speak"
        id="sp-4"
        arabic="السوق"
        english="market"
        onResult={vi.fn()}
        onUnavailable={vi.fn()}
        onRetry={onRetry}
      />,
    );
    cleanup = harness.cleanup;

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ابدأ التسجيل" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "أوقف التسجيل" }));
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /أعد المحاولة|جرّب مرة/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /أعد المحاولة|جرّب مرة/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
