import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDailyGoal } from "@/lib/todayCompletion";
import { aUserXp } from "@/test/support/factories";
import { renderWithProviders } from "@/test/support/react/harness";
import { DailyGoal } from "./DailyGoal";

/** The day's points against a goal the learner sets themselves. */

let cleanup: (() => void) | undefined;
beforeEach(() => localStorage.clear());
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
  localStorage.clear();
});

const render = () => {
  const harness = renderWithProviders(<DailyGoal />, {
    persona: "free",
    seed: (backend) =>
      backend.db.seed("user_xp", [aUserXp({ xp_today: 20, xp_today_date: new Date().toISOString().slice(0, 10) })]),
  });
  cleanup = harness.cleanup;
};
const open = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /هدف اليوم: 20 من 100 نقطة/ }));
  return screen.findByLabelText("هدف النقاط اليومي");
};

describe("DailyGoal", () => {
  it("saves a new goal and shows it at once", async () => {
    render();
    fireEvent.change(await open(), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "احفظ الهدف" }));

    expect(await screen.findByText("20 من 50 نقطة")).toBeInTheDocument();
    expect(getDailyGoal()).toBe(50);
  });

  it.each(["", "5", "1001"])("does not take %j as a goal", async (value) => {
    render();
    fireEvent.change(await open(), { target: { value } });

    expect(screen.getByRole("button", { name: "احفظ الهدف" })).toBeDisabled();
    expect(getDailyGoal()).toBe(100);
  });
});
