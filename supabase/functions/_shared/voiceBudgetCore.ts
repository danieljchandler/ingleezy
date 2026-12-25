// Pure half of the voice-minute budget: tier allowances, report clamping and
// month-window arithmetic. Free of Deno globals and esm.sh imports so it can
// be unit-tested from the frontend Vitest suite
// (src/test/voiceBudgetCore.test.ts) while the IO half (voiceBudget.ts) stays
// a Deno edge-function module — the same split as learnerProfileCore.ts.
//
// Why minutes and not sessions: a session cap treats a 30-second call and a
// two-hour call as the same unit, while the upstream bills by the minute. The
// meter is what makes the cheapest tier's cost bounded.

export type VoiceTier = "free" | "standard" | "allin";

/**
 * Monthly voice allowance in seconds, per subscription tier. The numbers are a
 * product policy and deliberately easy to change; the mechanism is not.
 * Admins are unmetered and never consult this table.
 */
export const VOICE_MONTHLY_SECONDS: Record<VoiceTier, number> = {
  free: 30 * 60, // practice mode only — assistant mode is subscribers-only
  standard: 120 * 60,
  allin: 300 * 60,
};

/**
 * Ceiling on a single reported call. The client reports its own elapsed time,
 * so the value is clamped, never trusted: a forged report can cost its sender
 * at most one two-hour call, not a whole month.
 */
export const MAX_REPORT_SECONDS = 2 * 60 * 60;

/** Coerce a client-supplied duration into a safe integer number of seconds. */
export function clampReportedSeconds(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), MAX_REPORT_SECONDS);
}

/**
 * The UTC calendar-month window containing `now`, as ISO strings for a
 * created_at range query. UTC rather than the learner's timezone: the budget
 * is a billing boundary, not a study-day boundary, and it must mean the same
 * thing on every device the account signs in from.
 */
export function monthWindow(now: Date): { start: string; end: string } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)).toISOString(),
    end: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

export function remainingSeconds(limitSeconds: number, usedSeconds: number): number {
  return Math.max(0, limitSeconds - Math.max(0, usedSeconds));
}

/**
 * Longest single live call the budget will reserve for. Minting holds this
 * much (or what is left of the month, if less) against the learner's balance
 * up front, so a client that never reports a duration is still charged for the
 * call it opened. Sits below MAX_REPORT_SECONDS: that one caps what a *report*
 * may claim, this one is what a *mint* commits to.
 */
export const MAX_SESSION_SECONDS = 20 * 60;

/** Below this much remaining budget a call is not worth opening. */
export const MIN_MINT_SECONDS = 30;

/**
 * Slack between minting and the call starting that a settlement does not bill.
 *
 * Zero since the Gemini engine (PR 55 review, 2026-12-05). A minted token
 * cannot be revoked: it stays usable until its own expiry, which is the hold.
 * With 90 s of slack a client could settle a moment after minting, have the
 * whole hold deleted, and still talk on the token. A settlement now never
 * refunds below the wall-clock time since the mint, so an honest learner pays
 * for the few seconds of connecting, and an early settle gets back only the
 * time not yet passed.
 */
export const SETTLE_GRACE_SECONDS = 0;

/** How much to reserve at mint: the session ceiling, or what is left if less. */
export function holdSeconds(remaining: number): number {
  const r = Math.floor(Number.isFinite(remaining) ? remaining : 0);
  return Math.max(0, Math.min(r, MAX_SESSION_SECONDS));
}

/** Whether there is enough budget left to open a call at all. */
export function canMint(remaining: number): boolean {
  return remaining >= MIN_MINT_SECONDS;
}

/**
 * What a reserved call is finally charged.
 *
 * The client's report is a claim, never a fact, so it is bounded on both
 * sides. Above: never more than was reserved. Below: a call cannot have lasted
 * less than the time that has passed since it was minted, less the grace for
 * starting up — so reporting "1 second" and then talking for twenty minutes
 * still settles at roughly twenty minutes. A report that never comes leaves
 * the whole reservation charged, which is the other half of the same rule.
 */
export function settledSeconds(
  reported: unknown,
  heldSeconds: number,
  elapsedSinceMintSeconds: number,
): number {
  const held = Math.max(0, Math.floor(heldSeconds));
  const claimed = clampReportedSeconds(reported);
  const elapsed = Number.isFinite(elapsedSinceMintSeconds) ? Math.max(0, elapsedSinceMintSeconds) : 0;
  const floor = Math.max(0, Math.floor(elapsed) - SETTLE_GRACE_SECONDS);
  return Math.min(held, Math.max(claimed, floor));
}
