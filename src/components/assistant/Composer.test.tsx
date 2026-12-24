import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Composer, type ComposerProps } from "./Composer";

/** The one box every question is asked in. The microphone itself is useVoiceAnswer's, tested there. */

const voice = vi.hoisted(() => ({
  recording: false,
  transcribing: false,
  start: vi.fn(),
  stop: vi.fn(),
  onText: undefined as ((text: string) => void) | undefined,
  language: undefined as string | undefined,
}));
vi.mock("@/hooks/useVoiceAnswer", () => ({
  useVoiceAnswer: (onText: (text: string) => void, language: string) => {
    voice.onText = onText;
    voice.language = language;
    return voice;
  },
}));

beforeEach(() => {
  voice.recording = false;
  voice.start.mockReset();
  voice.stop.mockReset();
  localStorage.removeItem("ingleezy:ask-dictation");
});

function setup(props: Partial<ComposerProps> = {}, initial = "") {
  const onSubmit = vi.fn();
  const Host = () => {
    const [value, setValue] = useState(initial);
    return (
      <Composer value={value} onValueChange={setValue} onSubmit={onSubmit} placeholder="اكتب…" label="سؤالك" {...props} />
    );
  };
  render(<Host />);
  return { onSubmit, box: screen.getByRole("textbox", { name: "سؤالك" }) };
}

describe("Composer", () => {
  it("sends on Enter, and not on Shift+Enter, an empty box, or Enter that accepts a keyboard suggestion", () => {
    const { onSubmit, box } = setup();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByRole("button", { name: "أرسل" })).toBeDisabled();
    fireEvent.change(box, { target: { value: "hi" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("turns the send key into a stop key while a reply is coming, and sends nothing meanwhile", () => {
    const onStop = vi.fn();
    const { onSubmit, box } = setup({ busy: true, onStop }, "next question");

    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "أرسل" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "أوقف الرد" }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("puts what was said after what was typed, to be read before it is sent", () => {
    const { onSubmit, box } = setup({}, "ما معنى ");
    act(() => voice.onText?.("break a leg"));

    expect(box).toHaveValue("ما معنى break a leg");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("listens for Arabic, and remembers a switch to English", () => {
    setup();
    expect(voice.language).toBe("ar");
    fireEvent.click(screen.getByRole("button", { name: /الميكروفون يسمع العربية/ }));

    expect(voice.language).toBe("en");
    expect(localStorage.getItem("ingleezy:ask-dictation")).toBe("en");
  });

  it("offers no choice of language where the moment decides it", () => {
    setup({ dictationLanguage: "en" });

    expect(voice.language).toBe("en");
    expect(screen.queryByRole("button", { name: /الميكروفون يسمع/ })).not.toBeInTheDocument();
  });

  it("stops the take it is recording", () => {
    voice.recording = true;
    setup();
    fireEvent.click(screen.getByRole("button", { name: "أوقف التسجيل" }));
    expect(voice.stop).toHaveBeenCalled();
  });
});
