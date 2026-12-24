import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aUserXp } from "@/test/support/factories";
import { useDailyGoal } from "./useDailyGoal";

/** Today's points beside the learner's own goal, as Today and Learn both show them. */

let cleanup: (() => void) | undefined;
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup?.();
  localStorage.clear();
});

const render = (xp: Record<string, unknown>) => {
  const rendered = renderHookWithProviders(() => useDailyGoal(), {
    persona: "free",
    seed: (backend) => backend.db.seed("user_xp", [aUserXp(xp)]),
  });
  cleanup = rendered.cleanup;
  return rendered;
};

describe("useDailyGoal", () => {
  it("gives today's points and the default goal", async () => {
    const { result } = render({ xp_today: 35, xp_today_date: new Date().toISOString().slice(0, 10) });

    await waitFor(() => expect(result.current.xpToday).toBe(35));
    expect(result.current.goal).toBe(100);
  });

  it("follows a changed goal, whichever screen changed it", async () => {
    const { result } = render({});

    act(() => result.current.setGoal(60));
    expect(result.current.goal).toBe(60);
  });
});
