import { act, fireEvent, screen } from "@testing-library/react";
import { Play } from "lucide-react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TodayTask, TodayTaskId } from "@/hooks/useTodayQueue";
import { getCompletedToday } from "@/lib/todayCompletion";
import { buildPlan } from "@/lib/todayPlan";
import { renderWithProviders } from "@/test/support/react/harness";
import { TodayQueue } from "./TodayQueue";

/**
 * The rest of the day under its next step. Every task the queue offers has to
 * stay reachable from here, and opening one must not count as doing it.
 */

let cleanup: (() => void) | undefined;
beforeEach(() => localStorage.clear());
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
});

const TITLES: [TodayTaskId, string][] = [
  ["listening", "شاهد فيديو اليوم"],
  ["flashcards", "راجع 3 كلمات"],
  ["daily-challenge", "تحدي اليوم"],
  ["daily-story", "قصة اليوم"],
  ["reading", "اقرأ نصاً قصيراً"],
  ["set-phrases", "تدرّب على 4 عبارات"],
  ["souq", "مقال من أخبار السوق"],
];
const day = (...done: TodayTaskId[]): TodayTask[] =>
  TITLES.map(([id, title]) => ({
    id, title, route: `/${id}`, estMinutes: 3, icon: Play, done: done.includes(id), xpEstimate: 10,
  }));

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function render(tasks: TodayTask[], shown: TodayTaskId[] = ["listening"]) {
  const harness = renderWithProviders(
    <>
      <TodayQueue plan={buildPlan(tasks)} shown={shown} />
      <Where />
    </>,
    { persona: "free" },
  );
  cleanup = harness.cleanup;
  return harness;
}
const row = (name: RegExp) => screen.queryByRole("link", { name });

describe("the list", () => {
  it("leaves out what the page already shows, and says how long the rest takes", () => {
    render(day());

    expect(screen.getByRole("heading", { name: "إذا كان لديك وقت" })).toBeInTheDocument();
    expect(row(/شاهد فيديو اليوم/)).toBeNull();
    expect(row(/راجع 3 كلمات/)).toHaveTextContent("3 دقائق");
  });

  it("says how far through the plan the learner is", () => {
    render(day("listening"));
    expect(screen.getByText("أنجزت 1 من 3 في خطة اليوم")).toBeInTheDocument();
  });

  it("marks what is done, in words too", () => {
    render(day("flashcards"));

    fireEvent.click(screen.getByRole("button", { name: "أظهر 2 أخرى" }));
    expect(row(/^اكتملت: راجع 3 كلمات/)).toBeInTheDocument();
  });

  it("folds past four and unfolds on a tap", () => {
    render(day());
    expect(screen.getAllByRole("link")).toHaveLength(4);

    const toggle = screen.getByRole("button", { name: "أظهر 2 أخرى" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);

    expect(screen.getAllByRole("link")).toHaveLength(6);
    expect(screen.getByRole("button", { name: "أظهر أقل" })).toHaveAttribute("aria-expanded", "true");
  });

  it("opens a task without completing it", () => {
    render(day());

    fireEvent.click(row(/اقرأ نصاً قصيراً/)!);
    expect(screen.getByTestId("where")).toHaveTextContent("/reading");
    expect([...getCompletedToday()]).not.toContain("reading");
  });
});

describe("a finished plan", () => {
  it("is congratulated, with the extras still on offer", () => {
    render(day("listening", "flashcards", "daily-challenge"), ["daily-story"]);

    expect(screen.getByText("أتممت خطة اليوم")).toBeInTheDocument();
    expect(row(/^اقرأ نصاً قصيراً/)).toBeInTheDocument();
  });
});

describe("an empty queue", () => {
  it("renders nothing rather than an empty list", () => {
    const { container } = render([]);
    expect(container.querySelector("section")).toBeNull();
  });
});
