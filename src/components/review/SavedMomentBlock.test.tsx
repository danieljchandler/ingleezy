import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SavedMomentBlock, type SavedMoment } from "./SavedMomentBlock";

const show = (moment: SavedMoment) =>
  render(
    <MemoryRouter>
      <SavedMomentBlock moment={moment} />
    </MemoryRouter>,
  );

describe("SavedMomentBlock", () => {
  it("links to the clip at the second the word was said", () => {
    show({ moment_video_id: "vid-1", moment_start_ms: 12_900, moment_title: "Coffee order" });
    expect(screen.getByRole("link", { name: /شاهد اللحظة/ })).toHaveAttribute("href", "/discover/vid-1?t=12");
    expect(screen.getByText("Coffee order")).toBeInTheDocument();
  });

  it("starts at the beginning when the time was not kept", () => {
    show({ moment_video_id: "vid-1" });
    expect(screen.getByRole("link")).toHaveAttribute("href", "/discover/vid-1?t=0");
  });

  it("draws nothing for a word that came from nowhere", () => {
    const { container } = show({ moment_video_id: null, moment_title: "Orphan" });
    expect(container).toBeEmptyDOMElement();
  });
});
