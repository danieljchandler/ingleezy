import { describe, expect, it } from "vitest";
import { weeklyXp } from "./weeklyXp";

const wednesday = new Date("2026-12-23T12:00:00Z");

describe("weeklyXp", () => {
  it("counts a row of this week", () => {
    expect(weeklyXp({ xp_this_week: 120, week_start_date: "2026-12-21" }, wednesday)).toBe(120);
  });

  it("counts last week's figure as nothing yet", () => {
    expect(weeklyXp({ xp_this_week: 900, week_start_date: "2026-12-14" }, wednesday)).toBe(0);
  });

  it("is 0 for a learner with no row", () => {
    expect(weeklyXp(null, wednesday)).toBe(0);
    expect(weeklyXp({ xp_this_week: null, week_start_date: "2026-12-21" }, wednesday)).toBe(0);
  });
});
