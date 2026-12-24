import { describe, expect, it } from "vitest";
import { computeFluencyMetrics } from "../../supabase/functions/_shared/fluencyMetricsCore";

/** Words of 0.3 s, each after the given silence. */
const spoken = (...items: [string, number][]) => {
  let clock = 0;
  return items.map(([text, silence]) => {
    const start = clock + silence;
    clock = start + 0.3;
    return { text, start, end: clock };
  });
};

describe("computeFluencyMetrics", () => {
  it("counts words, pauses and runs, with fillers apart", () => {
    const words = spoken(["I", 0], ["like", 0.1], ["um,", 0.6], ["tea.", 2], ["tea", 0.49]);
    const m = computeFluencyMetrics("", words, 30);
    expect(m).toMatchObject({
      wordCount: 4,
      wordsPerMinute: 8,
      fillerCount: 1,
      repetitionCount: 1,
      pauseCount: 2,
      longPauseCount: 1,
      pausesPerMinute: 4,
      meanRunWords: 1.3,
    });
  });

  it("measures the rate but not the pauses when no word times are known", () => {
    const m = computeFluencyMetrics("Yesterday I went home.", null, 12);
    expect(m.wordsPerMinute).toBe(20);
    expect(m.pauseCount).toBeNull();
    expect(m.meanRunWords).toBeNull();
  });

  it("trusts the last word over a recording length that is too short", () => {
    expect(computeFluencyMetrics("", [{ text: "hello", start: 9, end: 10 }], 1).durationSec).toBe(10);
  });

  it("does not see a pause inside words that overlap", () => {
    const m = computeFluencyMetrics("", [
      { text: "a", start: 0, end: 3 },
      { text: "b", start: 1, end: 1.2 },
      { text: "c", start: 3.1, end: 3.4 },
    ], 4);
    expect(m.pauseCount).toBe(0);
  });

  it("has no rate for an empty take", () => {
    expect(computeFluencyMetrics("", [], 0)).toMatchObject({ wordCount: 0, wordsPerMinute: null, pauseCount: null });
  });
});
