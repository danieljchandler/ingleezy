import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordAnswer, startTally } from "@/lib/sessionTally";
import type { Rating } from "@/lib/spacedRepetition";

const streak = vi.hoisted(() => ({ days: 0 }));
vi.mock("@/hooks/useReviewStreak", () => ({ useReviewStreak: () => ({ days: streak.days, week: [], isLoading: false }) }));

import { SessionSummary } from "./SessionSummary";

const tallyOf = (...answers: Array<[string, Rating]>) =>
  answers.reduce(
    (tally, [word, rating], i) =>
      recordAnswer(tally, { key: word, english: word, arabic: `ع-${word}`, rating, at: (i + 1) * 60_000 }),
    startTally(0),
  );

beforeEach(() => {
  streak.days = 0;
});

describe("SessionSummary", () => {
  it("says nothing when nothing was answered", () => {
    const { container } = render(<SessionSummary tally={startTally(0)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("counts the cards, the share remembered, the time and the streak", () => {
    streak.days = 6;
    render(<SessionSummary tally={tallyOf(["a", "good"], ["b", "again"], ["c", "easy"], ["d", "hard"])} />);
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("تذكّرتها")).toBeInTheDocument();
    expect(screen.getByText("6")).toBeInTheDocument();
    expect(screen.getAllByText("4")).toHaveLength(2); // four cards, four minutes
  });

  it("leaves a streak of zero out rather than printing it", () => {
    render(<SessionSummary tally={tallyOf(["a", "good"])} />);
    expect(screen.queryByText("أيام متتالية")).toBeNull();
  });

  it("lists the words that got away, and only those", () => {
    render(<SessionSummary tally={tallyOf(["market", "again"], ["queue", "good"])} />);
    expect(screen.getByRole("heading", { name: "كلمات تحتاج انتباهك" })).toBeInTheDocument();
    expect(screen.getByText("market")).toBeInTheDocument();
    expect(screen.queryByText("queue")).toBeNull();
  });
});
