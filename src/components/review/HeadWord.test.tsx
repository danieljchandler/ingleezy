import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HeadWord } from "./HeadWord";

describe("HeadWord", () => {
  it("prints the word as a real heading, left to right", () => {
    render(<HeadWord text="market" />);
    const heading = screen.getByRole("heading", { name: "market" });
    expect(heading).toHaveAttribute("dir", "ltr");
    expect(heading).toHaveAttribute("lang", "en");
  });

  it("sets an Arabic prompt right to left and keeps the translator off it", () => {
    render(<HeadWord text="السوق" />);
    const heading = screen.getByRole("heading", { name: "السوق" });
    expect(heading).toHaveAttribute("dir", "rtl");
    // An Arabic word the interface also uses would be printed in English: the answer.
    expect(heading).toHaveAttribute("data-no-translate");
  });
});
