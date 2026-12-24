import { describe, expect, it } from "vitest";
import { formatClock, lineIndexAt, lineStartTimes } from "./listenSync";

describe("lineStartTimes", () => {
  it("is the running sum of the durations before each line, fractions kept", () => {
    expect(lineStartTimes([1.25, 0.5, 2.125, 3], 4)).toEqual([0, 1.25, 1.75, 3.875]);
  });

  it("counts an unusable duration as zero", () => {
    expect(lineStartTimes([2, Number.NaN, -1, 3], 4)).toEqual([0, 2, 2, 2]);
  });

  it("is empty with no timings, and never longer than the script", () => {
    expect(lineStartTimes(null, 3)).toEqual([]);
    expect(lineStartTimes([1, 1, 1], 2)).toEqual([0, 1]);
  });
});

describe("lineIndexAt", () => {
  const starts = lineStartTimes([2, 3, 4], 3);

  it("finds the line whose span holds the time", () => {
    expect(lineIndexAt(starts, 0)).toBe(0);
    expect(lineIndexAt(starts, 1.99)).toBe(0);
    expect(lineIndexAt(starts, 2)).toBe(1);
    expect(lineIndexAt(starts, 3600)).toBe(2);
  });

  it("skips a line that has no length", () => {
    expect(lineIndexAt(lineStartTimes([2, 0, 3], 3), 2)).toBe(2);
  });

  it("is null with nothing timed or no usable time", () => {
    expect(lineIndexAt([], 3)).toBeNull();
    expect(lineIndexAt(starts, Number.NaN)).toBeNull();
  });
});

describe("formatClock", () => {
  it("reads as minutes and seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(75.9)).toBe("1:15");
    expect(formatClock(Number.NaN)).toBe("0:00");
  });
});
