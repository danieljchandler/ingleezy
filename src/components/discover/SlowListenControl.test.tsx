import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlowListenControl } from "./SlowListenControl";

function fakeAudio() {
  const a = {
    paused: true,
    ended: false,
    currentTime: 0,
    playbackRate: 1,
    preload: "",
    play: vi.fn(() => {
      a.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(() => {
      a.paused = true;
    }),
  };
  return a;
}

describe("SlowListenControl", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is disabled without audio or a timed line", () => {
    render(<SlowListenControl audioUrl={null} startMs={0} />);
    expect(screen.getByRole("button", { name: "استمع ببطء" })).toBeDisabled();
  });

  it("parks the synced player, replays the phrase at the chosen rate, and stops at its end", async () => {
    const audio = fakeAudio();
    const onBeforePlay = vi.fn();
    render(
      <SlowListenControl
        audioUrl="https://example.test/a.mp3"
        startMs={2000}
        endMs={3000}
        onBeforePlay={onBeforePlay}
        createAudio={() => audio as unknown as HTMLAudioElement}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "0.5×" }));
    expect(screen.getByRole("button", { name: "0.5×" })).toHaveAttribute("aria-pressed", "true");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "استمع ببطء" }));
    });
    expect(onBeforePlay).toHaveBeenCalled();
    expect(audio.playbackRate).toBe(0.5);
    expect(audio.currentTime).toBe(2);
    expect(screen.getByRole("button", { name: "أوقف" })).toHaveAttribute("aria-pressed", "true");

    audio.currentTime = 3.1;
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(audio.pause).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "استمع ببطء" })).toBeInTheDocument();
  });

  it("stops when pressed again", async () => {
    const audio = fakeAudio();
    render(
      <SlowListenControl
        audioUrl="https://example.test/a.mp3"
        startMs={0}
        createAudio={() => audio as unknown as HTMLAudioElement}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "استمع ببطء" }));
    });
    expect(audio.playbackRate).toBe(0.75);
    fireEvent.click(screen.getByRole("button", { name: "أوقف" }));
    expect(audio.pause).toHaveBeenCalled();
  });

  it("falls back quietly when the browser refuses to play", async () => {
    const audio = fakeAudio();
    audio.play = vi.fn(() => Promise.reject(new Error("blocked")));
    render(
      <SlowListenControl
        audioUrl="https://example.test/a.mp3"
        startMs={0}
        createAudio={() => audio as unknown as HTMLAudioElement}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "استمع ببطء" }));
    });
    expect(screen.getByRole("button", { name: "استمع ببطء" })).toHaveAttribute("aria-pressed", "false");
  });
});
