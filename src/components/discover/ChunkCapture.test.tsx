import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChunkCapture } from "./ChunkCapture";

const text = "Well, on the other hand, it's fine.";

vi.mock("@/components/practice/ChunkCoachSheet", () => ({
  ChunkCoachSheet: ({ phrase }: { phrase: unknown }) => <output>{JSON.stringify(phrase)}</output>,
}));

describe("ChunkCapture", () => {
  it("opens practice on the picked phrase, even when no meaning came back", async () => {
    render(<ChunkCapture text={text} translate={vi.fn().mockRejectedValue(new Error("down"))} onSave={vi.fn()} />);
    expect(screen.getByRole("button", { name: "تدرّب عليها" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "on" }));
    fireEvent.click(screen.getByRole("button", { name: "hand," }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "تدرّب عليها" }));
    });
    expect(JSON.parse(screen.getByRole("status").textContent!)).toEqual({ english: "on the other hand", line: text });
  });

  it("saves the picked run as one phrase with its Arabic meaning", async () => {
    const translate = vi.fn().mockResolvedValue("من ناحية أخرى");
    const onSave = vi.fn();
    render(<ChunkCapture text={text} sentenceArabic="طيب، من ناحية ثانية، عادي." translate={translate} onSave={onSave} />);

    const save = screen.getByRole("button", { name: "احفظ العبارة" });
    expect(save).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "on" }));
    // One word is a word, not a chunk: the transcript already saves those.
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "hand," }));
    expect(screen.getByRole("button", { name: "the" })).toHaveAttribute("aria-pressed", "true");

    await act(async () => {
      fireEvent.click(save);
    });
    expect(translate).toHaveBeenCalledWith("on the other hand");
    expect(onSave).toHaveBeenCalledWith({
      english: "on the other hand",
      arabic: "من ناحية أخرى",
      sentenceText: "طيب، من ناحية ثانية، عادي.",
      sentenceEnglish: text,
    });
    expect(screen.getByRole("button", { name: "محفوظة" })).toBeDisabled();
  });

  it("starts a new pick on a third tap, and closes", () => {
    const onClose = vi.fn();
    render(<ChunkCapture text={text} translate={vi.fn()} onSave={vi.fn()} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "on" }));
    fireEvent.click(screen.getByRole("button", { name: "other" }));
    fireEvent.click(screen.getByRole("button", { name: "fine." }));
    expect(screen.getByRole("button", { name: "on" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "fine." })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "أغلق" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("still saves when no meaning comes back", async () => {
    const onSave = vi.fn();
    render(<ChunkCapture text="give up now" translate={vi.fn().mockResolvedValue(null)} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "give" }));
    fireEvent.click(screen.getByRole("button", { name: "up" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "احفظ العبارة" }));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ english: "give up", arabic: "" }));
  });
});
