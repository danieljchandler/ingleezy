import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MeaningCheck } from "./MeaningCheck";

const base = { word: "map", options: ["جسر", "خريطة", "رخيص"], answer: "خريطة" };

describe("MeaningCheck", () => {
  it("takes one answer and says nothing before it", () => {
    const onPick = vi.fn();
    render(<MeaningCheck {...base} picked={null} onPick={onPick} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "جسر" }));
    expect(onPick).toHaveBeenCalledWith("جسر");
  });

  it("marks the wrong pick and the right answer, in words too", () => {
    render(<MeaningCheck {...base} picked="جسر" onPick={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("ليست هذه. المعنى هنا: خريطة");
    expect(screen.getByRole("button", { name: "خريطة" }).className).toContain("border-success");
    expect(screen.getByRole("button", { name: "جسر" }).className).toContain("border-destructive");
    for (const option of base.options) expect(screen.getByRole("button", { name: option })).toBeDisabled();
  });

  it("says when it was right", () => {
    render(<MeaningCheck {...base} picked="خريطة" onPick={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("إجابة صحيحة");
  });
});
