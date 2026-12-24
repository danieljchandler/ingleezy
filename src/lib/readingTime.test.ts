import { expect, it } from "vitest";
import { readingMinutes } from "./readingTime";

it("counts whole minutes at a learner's pace, never less than one", () => {
  expect(readingMinutes("One short line.")).toBe(1);
  expect(readingMinutes(Array(330).fill("word").join(" "))).toBe(3);
});

it("says nothing about a text it does not have", () => {
  expect(readingMinutes(null)).toBeNull();
  expect(readingMinutes("  \n ")).toBeNull();
});
