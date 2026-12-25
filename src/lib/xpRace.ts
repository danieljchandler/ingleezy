import type { Challenge } from "@/hooks/useSocial";

/**
 * Where each points race stands for one learner.
 *
 * The database moves the score and names the winner (20261225100100_xp_races.sql),
 * but nothing writes to a race whose time runs out, so that ending is worked
 * out here from its expiry.
 */
export type RaceEnd = "won" | "lost" | "timeout";

export interface Races {
  /** Waiting for this learner's answer. */
  incoming: Challenge[];
  /** Sent, and the other has not answered. */
  waiting: Challenge[];
  running: Challenge[];
  /** Ended in the last week, newest first. */
  finished: { race: Challenge; end: RaceEnd }[];
}

const SHOW_FINISHED_MS = 7 * 86_400_000;

export function sortRaces(challenges: readonly Challenge[], userId: string, now = Date.now()): Races {
  const races: Races = { incoming: [], waiting: [], running: [], finished: [] };
  const ended: { race: Challenge; end: RaceEnd; at: number }[] = [];

  for (const race of challenges) {
    const expiry = new Date(race.expires_at).getTime();
    if (race.status === "completed") {
      const at = race.completed_at ? new Date(race.completed_at).getTime() : expiry;
      ended.push({ race, end: race.winner_id === userId ? "won" : "lost", at });
    } else if (race.status === "active") {
      if (expiry > now) races.running.push(race);
      else ended.push({ race, end: "timeout", at: expiry });
    } else if (race.status === "pending" && expiry > now) {
      races[race.challenged_id === userId ? "incoming" : "waiting"].push(race);
    }
  }

  races.finished = ended
    .filter(({ at }) => now - at < SHOW_FINISHED_MS)
    .sort((a, b) => b.at - a.at)
    .map(({ race, end }) => ({ race, end }));
  return races;
}
