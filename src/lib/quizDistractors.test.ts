import { describe, expect, it } from "vitest";
import { buildChoices, otherEnglishWords, otherMeanings, pickDistractors, seededShuffle } from "./quizDistractors";

describe("quizDistractors", () => {
  it("shuffles deterministically for the same seed", () => {
    const items = ["a", "b", "c", "d", "e"];
    expect(seededShuffle(items, "card-1")).toEqual(seededShuffle(items, "card-1"));
    expect(buildChoices("market", ["house", "Market", "school", "book", "pen"], "c1")).toHaveLength(4);
    expect(pickDistractors(["house", "House", "book"], "market", "c1")).toEqual(
      expect.arrayContaining(["house", "book"]),
    );
  });

  it("filters own meanings and duplicate English words from Arabic gloss distractors", () => {
    const pool = [
      { english: "market", arabic: "سوق" },
      { english: "Market", arabic: "متجر" },
      { english: "house", arabic: "بيت" },
      { english: "book", arabic: "كتاب" },
      { english: "home", arabic: "بيت" },
    ];
    expect(otherMeanings(pool, { english: "market", arabic: "سوق" })).toEqual(["بيت", "كتاب"]);
    expect(otherEnglishWords(pool, { english: "market", arabic: "سوق" })).toEqual(["house", "book", "home"]);
  });
});
