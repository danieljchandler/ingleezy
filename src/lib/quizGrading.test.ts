import { describe, expect, it } from "vitest";
import {
  englishSentenceHasWord,
  englishSimilarity,
  findEnglishWordSpan,
  gradeQuizAnswer,
  isCorrectRating,
  normalizeEnglishWord,
  singleWordSimilarity,
  wordSpanSimilarity,
} from "./quizGrading";

describe("quizGrading", () => {
  it("grades choice outcomes conservatively (max good, hint caps at hard)", () => {
    expect(gradeQuizAnswer({ kind: "choice", correct: true })).toBe("good");
    expect(gradeQuizAnswer({ kind: "choice", correct: true, hintUsed: true })).toBe("hard");
    expect(gradeQuizAnswer({ kind: "choice", correct: false })).toBe("again");
  });

  it("grades English speech outcomes across bands and similarity floor", () => {
    expect(gradeQuizAnswer({ kind: "speech", score: 92, similarity: 1 })).toBe("easy");
    expect(gradeQuizAnswer({ kind: "speech", score: 75, similarity: 0.9 })).toBe("good");
    expect(gradeQuizAnswer({ kind: "speech", score: 60, similarity: 0.9 })).toBe("hard");
    expect(gradeQuizAnswer({ kind: "speech", score: 95, similarity: 0.9, hintUsed: true })).toBe("hard");
    expect(gradeQuizAnswer({ kind: "speech", score: 95, similarity: 0.3 })).toBe("again");
    expect(gradeQuizAnswer({ kind: "speech", score: 40, similarity: 0.85, reply: true })).toBe("hard");
    expect(isCorrectRating("good")).toBe(true);
    expect(isCorrectRating("again")).toBe(false);
  });

  it("matches English words and sentences cleanly", () => {
    expect(normalizeEnglishWord("Market!")).toBe("market");
    expect(englishSimilarity("market", "Market.")).toBe(1);
    expect(englishSentenceHasWord("I went to the market yesterday.", "market")).toBe(true);
    expect(englishSentenceHasWord("The supermarket is open.", "market")).toBe(false);
    expect(findEnglishWordSpan("Market day", "market")).toEqual({ start: 0, end: 6 });
    expect(wordSpanSimilarity("I went to the market today", "market")).toBe(1);
    expect(wordSpanSimilarity("I went to the bat today", "cat")).toBeLessThan(0.5);
    expect(singleWordSimilarity("market house", "market")).toBeLessThan(0.5);
    expect(singleWordSimilarity("market", "market")).toBe(1);
    expect(singleWordSimilarity(null, "market")).toBeNull();
    expect(wordSpanSimilarity(null, "market")).toBeNull();
    expect(wordSpanSimilarity("the big house", "big house")).toBe(1);
    expect(englishSimilarity("", "")).toBe(1);
    expect(englishSimilarity("", "a")).toBe(0);
    expect(englishSimilarity("a", "")).toBe(0);
    expect(englishSimilarity("a", "b")).toBe(0);
    expect(findEnglishWordSpan("", "market")).toBeNull();
    expect(findEnglishWordSpan("market", "")).toBeNull();
    expect(gradeQuizAnswer({ kind: "speech", score: Number.NaN, similarity: null })).toBe("again");
    expect(gradeQuizAnswer({ kind: "speech", score: 40, similarity: 0.6, reply: true })).toBe("again");
    expect(gradeQuizAnswer({ kind: "speech", score: 40, similarity: 0.9 })).toBe("again");
  });
});
