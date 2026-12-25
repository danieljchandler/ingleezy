import { describe, expect, it } from "vitest";
import type { Challenge } from "@/hooks/useSocial";
import { sortRaces } from "./xpRace";

const ME = "me";
const FRIEND = "friend";
const NOW = Date.UTC(2026, 11, 25);
const day = (offset: number) => new Date(NOW + offset * 86_400_000).toISOString();

const race = (id: string, over: Partial<Challenge>): Challenge => ({
  id, challenger_id: ME, challenged_id: FRIEND, challenge_type: "xp_race", target_xp: 100, duration_days: 7,
  status: "active", challenger_progress: 0, challenged_progress: 0, winner_id: null,
  created_at: day(-1), expires_at: day(3), completed_at: null, ...over,
});

describe("sortRaces", () => {
  it("puts each race where the learner can act on it", () => {
    const races = sortRaces([
      race("sent", { status: "pending" }),
      race("received", { status: "pending", challenger_id: FRIEND, challenged_id: ME }),
      race("running", {}),
      race("declined", { status: "declined" }),
      race("never answered", { status: "pending", expires_at: day(-1) }),
    ], ME, NOW);
    expect(races.waiting.map((r) => r.id)).toEqual(["sent"]);
    expect(races.incoming.map((r) => r.id)).toEqual(["received"]);
    expect(races.running.map((r) => r.id)).toEqual(["running"]);
    expect(races.finished).toEqual([]);
  });

  it("says how a race ended, newest first, and forgets it after a week", () => {
    const { finished, running } = sortRaces([
      race("timed out", { expires_at: day(-2) }),
      race("won", { status: "completed", winner_id: ME, completed_at: day(-1) }),
      race("lost", { status: "completed", winner_id: FRIEND, completed_at: day(-3) }),
      race("old", { status: "completed", winner_id: ME, completed_at: day(-8) }),
    ], ME, NOW);
    expect(finished.map(({ race: r, end }) => [r.id, end])).toEqual([["won", "won"], ["timed out", "timeout"], ["lost", "lost"]]);
    expect(running).toEqual([]);
  });
});
