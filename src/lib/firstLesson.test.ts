import { describe, expect, it } from "vitest";
import { idFor } from "../../scripts/curriculum/build-seed.mjs";
import { FIRST_LESSONS, firstLessonFor } from "./firstLesson";

describe("the first lesson", () => {
  it("is the one the seed writes", () => {
    expect(FIRST_LESSONS).toEqual({ A1: idFor("en-a1-01"), A2: idFor("en-a2-01"), B1: idFor("en-b1-01") });
  });

  it.each([
    ["beginner", "A1"],
    ["basic", "A1"],
    ["elementary", "A2"],
    ["intermediate", "B1"],
    ["advanced", "B1"],
    ["anything else", "A1"],
  ] as const)("starts %s at %s", (level, stage) => {
    expect(firstLessonFor(level)).toBe(FIRST_LESSONS[stage]);
  });
});
