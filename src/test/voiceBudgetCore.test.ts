import { describe, expect, it } from "vitest";
import {
  canMint,
  clampReportedSeconds,
  holdSeconds,
  MAX_REPORT_SECONDS,
  MAX_SESSION_SECONDS,
  monthWindow,
  remainingSeconds,
  SETTLE_GRACE_SECONDS,
  settledSeconds,
  VOICE_MONTHLY_SECONDS,
} from "../../supabase/functions/_shared/voiceBudgetCore";

/**
 * The arithmetic behind the voice-minute meter. The client reports its own
 * call duration, so the clamp is a trust boundary, not a convenience — and the
 * month window is a billing boundary that has to mean the same thing on every
 * device, which is why it is UTC.
 */

describe("clampReportedSeconds", () => {
  it("floors a fractional duration to whole seconds", () => {
    expect(clampReportedSeconds(64.9)).toBe(64);
  });

  it("accepts a numeric string, since it crossed a JSON boundary", () => {
    expect(clampReportedSeconds("120")).toBe(120);
  });

  it.each([
    ["negative", -5],
    ["zero", 0],
    ["negative zero", -0],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["not a number", "yesterday"],
    ["undefined", undefined],
    ["null", null],
  ])("turns %s into 0 rather than trusting it", (_label, value) => {
    expect(clampReportedSeconds(value)).toBe(0);
  });

  it("caps a single report at two hours", () => {
    // A forged report can cost its sender at most one long call, not a month.
    expect(clampReportedSeconds(999_999)).toBe(MAX_REPORT_SECONDS);
  });
});

describe("monthWindow", () => {
  it("spans the UTC calendar month containing the given moment", () => {
    const { start, end } = monthWindow(new Date("2026-08-12T15:30:00Z"));
    expect(start).toBe("2026-08-01T00:00:00.000Z");
    expect(end).toBe("2026-09-01T00:00:00.000Z");
  });

  it("rolls December into January of the next year", () => {
    const { start, end } = monthWindow(new Date("2026-12-31T23:59:59Z"));
    expect(start).toBe("2026-12-01T00:00:00.000Z");
    expect(end).toBe("2027-01-01T00:00:00.000Z");
  });

  it("is anchored to UTC, not the machine's timezone", () => {
    // 2026-09-01T00:30Z is still August in UTC-04:00; the budget must not be.
    const { start } = monthWindow(new Date("2026-09-01T00:30:00Z"));
    expect(start).toBe("2026-09-01T00:00:00.000Z");
  });
});

describe("remainingSeconds", () => {
  it("subtracts what was used", () => {
    expect(remainingSeconds(1800, 600)).toBe(1200);
  });

  it("bottoms out at zero once the budget is spent", () => {
    expect(remainingSeconds(1800, 5000)).toBe(0);
  });

  it("does not let corrupt negative usage inflate the balance", () => {
    expect(remainingSeconds(1800, -600)).toBe(1800);
  });
});

describe("the allowance table", () => {
  it("orders the tiers the way the pricing page does", () => {
    // The mechanism is tier-agnostic; this pins the policy's shape, not its
    // exact numbers — paying more must never buy fewer minutes.
    expect(VOICE_MONTHLY_SECONDS.free).toBeLessThan(VOICE_MONTHLY_SECONDS.standard);
    expect(VOICE_MONTHLY_SECONDS.standard).toBeLessThan(VOICE_MONTHLY_SECONDS.allin);
  });

  it("gives every tier enough seconds to open at least one call", () => {
    // Guards a units slip (minutes written where seconds are meant).
    for (const seconds of Object.values(VOICE_MONTHLY_SECONDS)) {
      expect(canMint(seconds)).toBe(true);
      // Minutes written where seconds are meant (30, 120, 300) would sit far below ten minutes.
      expect(seconds).toBeGreaterThanOrEqual(10 * 60);
    }
  });
});

describe("reservations", () => {
  it("holds a full session, or what is left if less", () => {
    expect(holdSeconds(10_000)).toBe(MAX_SESSION_SECONDS);
    expect(holdSeconds(300)).toBe(300);
    expect(holdSeconds(0)).toBe(0);
    expect(holdSeconds(Number.NaN)).toBe(0);
  });

  it("will not open a call on a sliver of budget", () => {
    expect(canMint(5)).toBe(false);
    expect(canMint(30)).toBe(true);
  });

  it("settles to the reported duration when it is plausible", () => {
    // Reported at hang-up: 110s since mint, reported 105s of talk, so 110
    // (the connecting seconds are billed), and an exact report is kept.
    expect(settledSeconds(105, 1200, 110)).toBe(110);
    expect(settledSeconds(110, 1200, 110)).toBe(110);
  });

  it("never charges more than was reserved", () => {
    expect(settledSeconds(7200, 1200, 10)).toBe(1200);
  });

  it("does not let a low report undercut the time that has passed", () => {
    expect(settledSeconds(1, 1200, 900)).toBe(900 - SETTLE_GRACE_SECONDS);
    expect(settledSeconds(0, 1200, 5000)).toBe(1200);
  });

  it("refunds an early settle only the time not yet passed (a token cannot be revoked)", () => {
    expect(SETTLE_GRACE_SECONDS).toBe(0);
    // Settled 2s after the mint claiming 0s: 2s stay charged, never a full refund.
    expect(settledSeconds(0, 900, 2)).toBe(2);
    expect(settledSeconds(0, 900, 60)).toBe(60);
  });

  it("treats garbage as a zero claim", () => {
    // Garbage claims nothing; the 10 seconds since the mint are still charged.
    expect(settledSeconds("abc", 1200, 10)).toBe(10);
    expect(settledSeconds(-5, 1200, Number.NaN)).toBe(0);
  });
});
