import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SpeakButton } from "./SpeakButton";

const speech = vi.hoisted(() => ({ url: vi.fn() }));
vi.mock("@/lib/englishSpeech", () => ({ englishSpeechUrl: speech.url }));

const played: { src: string; pause: ReturnType<typeof vi.fn>; onended: (() => void) | null }[] = [];

beforeEach(() => {
  played.length = 0;
  speech.url.mockReset().mockResolvedValue("blob:voice");
  vi.stubGlobal(
    "Audio",
    class {
      onended: (() => void) | null = null;
      pause = vi.fn();
      constructor(public src: string) {
        played.push(this);
      }
      play = () => Promise.resolve();
    },
  );
});

const tap = (button: HTMLElement) => act(async () => void fireEvent.click(button));

describe("SpeakButton", () => {
  it("fetches the voice only once tapped, and goes quiet at the end", async () => {
    render(<SpeakButton text="Hello there." />);
    expect(speech.url).not.toHaveBeenCalled();
    await tap(screen.getByRole("button", { name: "استمع إلى الجملة" }));
    expect(speech.url).toHaveBeenCalledWith("Hello there.");
    expect(played[0].src).toBe("blob:voice");
    act(() => played[0].onended?.());
    expect(screen.getByRole("button", { name: "استمع إلى الجملة" })).toBeInTheDocument();
  });

  it("plays the line's own recording when there is one", async () => {
    render(<SpeakButton text="Hello." url="https://x.test/line.mp3" />);
    await tap(screen.getByRole("button"));
    expect(speech.url).not.toHaveBeenCalled();
    expect(played[0].src).toBe("https://x.test/line.mp3");
  });

  it("stops one line when another starts", async () => {
    render(
      <>
        <SpeakButton text="One." label="one" />
        <SpeakButton text="Two." label="two" />
      </>,
    );
    await tap(screen.getByRole("button", { name: "one" }));
    await tap(screen.getByRole("button", { name: "two" }));
    expect(played[0].pause).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "one" })).toBeInTheDocument();
  });

  it("returns to rest when the voice cannot be made", async () => {
    speech.url.mockRejectedValue(new Error("capped"));
    render(<SpeakButton text="Hello." />);
    await tap(screen.getByRole("button"));
    expect(screen.getByRole("button", { name: "استمع إلى الجملة" })).toBeEnabled();
    expect(played).toHaveLength(0);
  });
});
