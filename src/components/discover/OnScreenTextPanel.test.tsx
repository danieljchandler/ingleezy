import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OnScreenTextPanel } from "./OnScreenTextPanel";

const lines = [
  { id: "a", text: "POV: your first day", lang: "en" as const, translation: "أول يوم لك", startSeconds: 3 },
  { id: "b", text: "Wait for it", lang: "en" as const, confidence: "low" as const },
];

describe("OnScreenTextPanel", () => {
  it("renders nothing when the clip has no text on screen", () => {
    const { container } = render(<OnScreenTextPanel lines={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the English overlay with its Arabic explanation, under its own heading", () => {
    render(<OnScreenTextPanel lines={lines} />);
    const region = screen.getByRole("region", { name: "نص على الشاشة" });
    expect(region).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "نص على الشاشة" })).toBeInTheDocument();
    expect(screen.getByText("POV: your first day")).toHaveAttribute("lang", "en");
    expect(screen.getByText("أول يوم لك")).toHaveAttribute("dir", "rtl");
    expect(screen.getByText("مقروء جزئيًا")).toBeInTheDocument();
  });

  it("hides the explanation when the learner switched help off", () => {
    render(<OnScreenTextPanel lines={lines} showTranslations={false} />);
    expect(screen.queryByText("أول يوم لك")).not.toBeInTheDocument();
  });

  it("jumps the player to a timed overlay; an untimed one is not a button", () => {
    const onSeek = vi.fn();
    render(<OnScreenTextPanel lines={lines} onSeek={onSeek} />);
    fireEvent.click(screen.getByRole("button", { name: /POV: your first day/ }));
    expect(onSeek).toHaveBeenCalledWith(3);
    expect(screen.queryByRole("button", { name: /Wait for it/ })).not.toBeInTheDocument();
  });
});
