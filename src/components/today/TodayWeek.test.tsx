import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { localDateKey } from "@/lib/localDate";
import { aReviewStreak, aUserXp, aWeeklyGoal } from "@/test/support/factories";
import { renderWithProviders } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { TodayWeek } from "./TodayWeek";

/**
 * The run, the last seven days it is made of, and the week's figures.
 *
 * The count and the cells have to agree, and a learner with no run has to be
 * invited to start one rather than shown a confident zero.
 */

let cleanup: (() => void) | undefined;
afterEach(async () => {
  // The providers resolve a session in the background; let it land before the
  // stubbed fetch is restored, or it escapes as a real network request.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
});

function render(seed: (backend: SupabaseBackend) => void) {
  const harness = renderWithProviders(<TodayWeek />, { persona: "free", seed });
  cleanup = harness.cleanup;
  return harness;
}
const streak = (...rows: Record<string, unknown>[]) => (backend: SupabaseBackend) =>
  backend.db.seed("review_streaks", rows);

describe("the run", () => {
  it("counts it and ticks the days it covers", async () => {
    render(streak(aReviewStreak({ current_streak: 3, last_review_date: localDateKey() })));

    await waitFor(() => expect(screen.getByRole("region", { name: "سلسلة 3 أيام" })).toBeInTheDocument());
    expect(screen.getByText("سلسلة 3 أيام")).toBeInTheDocument();
    expect(screen.getAllByLabelText("تم")).toHaveLength(3);
  });

  it("invites a learner with no run to start one", async () => {
    render(streak());

    expect(await screen.findByText("ابدأ سلسلتك اليوم")).toBeInTheDocument();
    expect(screen.queryAllByLabelText("تم")).toHaveLength(0);
    // Today is still drawn, as the one cell waiting to be filled.
    expect(screen.getByLabelText("اليوم")).toBeInTheDocument();
  });

  it("always draws seven days", () => {
    render(streak());

    expect(screen.getByRole("list", { name: "آخر سبعة أيام" }).children).toHaveLength(7);
  });
});

describe("the week's figures", () => {
  it("never shows a week smaller than the day in it", async () => {
    // The weekly row is written by a different call than the daily counter and
    // can lag it; "20 today, 0 this week" would read as a bug.
    render((backend) => {
      backend.db.seed("user_xp", [aUserXp({ xp_today: 20, xp_today_date: new Date().toISOString().slice(0, 10) })]);
      backend.db.seed("weekly_goals", [aWeeklyGoal({ earned_xp: 0, target_xp: 0, completed_reviews: 0, target_reviews: 0 })]);
    });

    await waitFor(() => expect(screen.getByText("نقاط الأسبوع").closest("div")).toHaveTextContent("20"));
  });
});
