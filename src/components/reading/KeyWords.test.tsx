import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeyWords } from "./KeyWords";

const WORDS = [{ english: "cafe", arabic: "مقهى" }, { english: "coffee", arabic: "قهوة" }];

describe("KeyWords", () => {
  it("keeps the meaning back until the page shows its Arabic", () => {
    const { rerender } = render(<KeyWords title="كلمات مهمة" words={WORDS} onSave={() => {}} />);
    expect(screen.queryByText("مقهى")).not.toBeInTheDocument();
    rerender(<KeyWords title="كلمات مهمة" words={WORDS} onSave={() => {}} showArabic />);
    expect(screen.getByText("مقهى")).toBeInTheDocument();
  });

  it("saves the tapped word, and not one that is already saved", () => {
    const onSave = vi.fn();
    render(<KeyWords title="كلمات مهمة" words={WORDS} onSave={onSave} isSaved={(w) => w.english === "cafe"} />);
    fireEvent.click(screen.getByRole("button", { name: "coffee" }));
    fireEvent.click(screen.getByRole("button", { name: "cafe" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(WORDS[1]);
  });

  it("draws nothing for a text with no key words", () => {
    const { container } = render(<KeyWords title="كلمات مهمة" words={[]} onSave={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
