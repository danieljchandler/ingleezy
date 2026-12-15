import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranscriptLine } from "@/types/transcript";
import { renderWithProviders } from "@/test/support/react/harness";
import { isOnScreenLine } from "@/lib/onScreenText";
import { OnScreenTextEditor } from "./OnScreenTextEditor";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const caption = (over: Partial<TranscriptLine> = {}): TranscriptLine => ({
  id: "s1",
  english: "POV: your mom finds the receipt",
  arabic: "تخيّل: أمك لقت الفاتورة",
  translation: "",
  tokens: [],
  source: "on_screen",
  ...over,
});

function render(lines: TranscriptLine[], englishClip = true) {
  const onChange = vi.fn();
  const onCulturalContextChange = vi.fn();
  const harness = renderWithProviders(
    <OnScreenTextEditor
      lines={lines}
      onChange={onChange}
      englishClip={englishClip}
      culturalContext="A joke about overspending."
      onCulturalContextChange={onCulturalContextChange}
    />,
  );
  cleanup = harness.cleanup;
  return { onChange, onCulturalContextChange };
}

describe("OnScreenTextEditor", () => {
  it("edits an English caption's text in `english` and its meaning in `arabic`", () => {
    const { onChange } = render([caption()]);
    fireEvent.change(screen.getByLabelText("On-screen text 1"), { target: { value: "POV: dad sees it" } });
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ english: "POV: dad sees it" })]);
    fireEvent.change(screen.getByLabelText("On-screen text 1 explanation"), { target: { value: "أبوك شافها" } });
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ arabic: "أبوك شافها" })]);
  });

  it("deletes a caption", () => {
    const { onChange } = render([caption(), caption({ id: "s2" })]);
    fireEvent.click(screen.getByLabelText("Delete on-screen text 1"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ id: "s2" })]);
  });

  it("adds a caption that the learner page reads as on-screen text", () => {
    const { onChange } = render([]);
    fireEvent.click(screen.getByRole("button", { name: /Add on-screen text/ }));
    const [added] = onChange.mock.calls[0][0] as TranscriptLine[];
    expect(isOnScreenLine(added)).toBe(true);
    expect(added.english).toBe("");
  });

  it("edits the cultural context", () => {
    const { onCulturalContextChange } = render([]);
    fireEvent.change(screen.getByLabelText("Cultural context"), { target: { value: "Why it's funny" } });
    expect(onCulturalContextChange).toHaveBeenCalledWith("Why it's funny");
  });
});
