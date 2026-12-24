import { describe, expect, it } from "vitest";
import { aimSeconds, compareTakes, figure, formatClock, MAX_TAKE_SECONDS, PROMPTS_SHOWN, promptsFor } from "./monologueTasks";

describe("aimSeconds", () => {
  it.each([
    [null, 30],
    ["A1", 30],
    ["a2", 45],
    ["B1", 60],
    ["C2", 60],
  ])("%s aims for %d", (level, seconds) => {
    expect(aimSeconds(level)).toBe(seconds);
    expect(seconds).toBeLessThanOrEqual(MAX_TAKE_SECONDS);
  });
});

describe("promptsFor", () => {
  it("shows a different set on the next page, then comes round again", () => {
    const [first, second, third] = [0, 1, 2].map((page) => promptsFor("B1", page).map((p) => p.question_en));
    expect(new Set([...first, ...second]).size).toBe(PROMPTS_SHOWN * 2);
    expect(third).toEqual(first);
  });

  it("asks each stage its own questions, and reads an unknown level as a beginner", () => {
    expect(promptsFor(undefined)).toEqual(promptsFor("A1"));
    expect(promptsFor("C1")[0]).not.toEqual(promptsFor("B1")[0]);
  });

  it("writes every question in both languages with something to start from", () => {
    for (const level of ["A1", "B1", "C1"]) {
      for (const prompt of [...promptsFor(level), ...promptsFor(level, 1)]) {
        expect(prompt.question_en).not.toMatch(/[\u0600-\u06FF]/);
        expect(prompt.question_ar).toMatch(/[\u0621-\u064A]/);
        expect(prompt.starters).toHaveLength(3);
      }
    }
  });
});

describe("compareTakes", () => {
  const take = { wordsPerMinute: 60, wordCount: 40, pausesPerMinute: 8, fillerCount: 3 };

  it("reads faster and longer as better, and more pauses as worse", () => {
    const now = { wordsPerMinute: 80, wordCount: 40, pausesPerMinute: 10, fillerCount: 0 };
    expect(compareTakes(take, now).map((c) => [c.key, c.change])).toEqual([
      ["wordsPerMinute", "better"],
      ["wordCount", "same"],
      ["pausesPerMinute", "worse"],
      ["fillerCount", "better"],
    ]);
  });

  it("does not call a small wobble a change", () => {
    expect(compareTakes(take, { ...take, wordsPerMinute: 63 })[0].change).toBe("same");
  });

  it("leaves out pauses when either take has no word times", () => {
    const keys = compareTakes(take, { ...take, pausesPerMinute: null }).map((c) => c.key);
    expect(keys).not.toContain("pausesPerMinute");
    expect(compareTakes(null, take)).toEqual([]);
  });
});

it("reads clocks and stored figures", () => {
  expect(formatClock(75.9)).toBe("1:15");
  expect(formatClock(-3)).toBe("0:00");
  expect(figure({ wordCount: "12" }, "wordCount")).toBeNull();
});
