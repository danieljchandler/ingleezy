import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PageSkeleton, shapeForPath } from "./skeleton-page";

/**
 * The loading fallback every lazy route falls through.
 *
 * The property under test is that the silhouette matches the destination. A
 * skeleton that promises a card grid and delivers a video player makes the
 * layout visibly rearrange itself on arrival, which reads as a glitch.
 */

describe("choosing a shape for the route", () => {
  it.each([
    ["/", "feed"],
    ["/discover", "feed"],
    ["/discover/abc123", "feed"],
    ["/review", "card"],
    ["/review/my-phrases", "card"],
    ["/quiz/lesson-1", "card"],
    ["/learn/lesson-1", "card"],
    ["/set-phrases/review", "card"],
    ["/my-words", "list"],
    ["/leaderboard", "list"],
    ["/library", "hub"],
    ["/me", "hub"],
    ["/admin/videos", "hub"],
    ["/today", "page"],
    ["/settings", "page"],
    ["/learn", "page"],
  ])("sends %s to the %s shape", (path, shape) => {
    expect(shapeForPath(path)).toBe(shape);
  });

  it("decides /review/my-words as a card before the my-words list rule can claim it", () => {
    expect(shapeForPath("/review/my-words")).toBe("card");
    expect(shapeForPath("/my-words")).toBe("list");
  });

  it("does not let a lookalike path borrow the review shape", () => {
    expect(shapeForPath("/reviewers")).toBe("page");
  });

  it("is case-insensitive and ignores a trailing slash, because a pasted link may have either", () => {
    expect(shapeForPath("/Review")).toBe("card");
    expect(shapeForPath("/my-words/")).toBe("list");
  });

  it("falls back to the general page shape for anything unrecognised", () => {
    expect(shapeForPath("/some-route-added-next-year")).toBe("page");
  });
});

describe("rendering", () => {
  const at = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <PageSkeleton />
      </MemoryRouter>,
    );

  it("announces loading and carries the test id the e2e suite waits on, whichever shape it picked", () => {
    for (const path of ["/", "/review", "/my-words", "/me", "/today"]) {
      const { unmount } = at(path);
      const status = screen.getByRole("status", { name: "جاري التحميل…" });
      expect(status).toHaveAttribute("data-testid", "page-skeleton");
      expect(status).toHaveAttribute("aria-busy", "true");
      unmount();
    }
  });

  it("renders the review shape with its four grading slots", () => {
    at("/review");
    expect(screen.getByRole("status", { name: "جاري التحميل…" })).toHaveAttribute("data-shape", "card");
    expect(screen.getAllByTestId("skeleton-grade-slot")).toHaveLength(4);
  });
});
