import { describe, expect, it } from "vitest";
import {
  REPLY_WORD_CLEAR,
  SPEECH_MATCH_FLOOR,
  SPEECH_THRESHOLDS,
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

describe("quizGrading: the rating rule", () => {
  it("never returns easy for a choice outcome, whatever the flags", () => {
    for (const correct of [true, false]) {
      for (const hintUsed of [true, false, undefined]) {
        expect(gradeQuizAnswer({ kind: "choice", correct, hintUsed })).not.toBe("easy");
      }
    }
  });

  it("gives easy only at the easy threshold with no hint", () => {
    const { easy, good, hard } = SPEECH_THRESHOLDS;
    expect(gradeQuizAnswer({ kind: "speech", score: easy, similarity: 1 })).toBe("easy");
    expect(gradeQuizAnswer({ kind: "speech", score: easy - 0.1, similarity: 1 })).toBe("good");
    expect(gradeQuizAnswer({ kind: "speech", score: 100, similarity: 1, hintUsed: true })).toBe("hard");
    expect(gradeQuizAnswer({ kind: "speech", score: easy, similarity: 1, hintUsed: true })).toBe("hard");
    // the good and hard edges are inclusive
    expect(gradeQuizAnswer({ kind: "speech", score: good, similarity: 1 })).toBe("good");
    expect(gradeQuizAnswer({ kind: "speech", score: good - 0.1, similarity: 1 })).toBe("hard");
    expect(gradeQuizAnswer({ kind: "speech", score: hard, similarity: 1 })).toBe("hard");
    expect(gradeQuizAnswer({ kind: "speech", score: hard - 0.1, similarity: 1 })).toBe("again");
  });

  it("grades by score when nothing was recognized (similarity null skips the floor)", () => {
    expect(gradeQuizAnswer({ kind: "speech", score: 90, similarity: null })).toBe("easy");
    expect(gradeQuizAnswer({ kind: "speech", score: 75, similarity: null })).toBe("good");
  });

  it("treats a similarity exactly at the floor as matching, below it as a miss", () => {
    expect(gradeQuizAnswer({ kind: "speech", score: 90, similarity: SPEECH_MATCH_FLOOR })).toBe("easy");
    expect(gradeQuizAnswer({ kind: "speech", score: 90, similarity: SPEECH_MATCH_FLOOR - 0.01 })).toBe("again");
  });

  it("rescues a low score to hard only for a reply where the word was clearly said", () => {
    const low = { kind: "speech" as const, score: 40 };
    expect(gradeQuizAnswer({ ...low, similarity: REPLY_WORD_CLEAR, reply: true })).toBe("hard");
    expect(gradeQuizAnswer({ ...low, similarity: REPLY_WORD_CLEAR - 0.01, reply: true })).toBe("again");
    expect(gradeQuizAnswer({ ...low, similarity: 1, reply: false })).toBe("again");
  });
});

describe("quizGrading: normalizing and similarity", () => {
  it("turns punctuation into a word break and collapses runs of whitespace", () => {
    expect(normalizeEnglishWord("well-known")).toBe("well known");
    expect(normalizeEnglishWord("Hello,world")).toBe("hello world");
    expect(normalizeEnglishWord("a   b\t\tc")).toBe("a b c");
    expect(normalizeEnglishWord("  (Hi!)  ")).toBe("hi");
  });

  it("scores edit distance exactly, for insert, delete and substitute", () => {
    expect(englishSimilarity("market", "marker")).toBeCloseTo(1 - 1 / 6, 10);
    expect(englishSimilarity("cat", "cats")).toBeCloseTo(0.75, 10);
    expect(englishSimilarity("cats", "cat")).toBeCloseTo(0.75, 10);
    expect(englishSimilarity("kitten", "sitting")).toBeCloseTo(1 - 3 / 7, 10);
    expect(englishSimilarity("flaw", "lawn")).toBeCloseTo(0.5, 10);
    expect(englishSimilarity("saturday", "sunday")).toBeCloseTo(1 - 3 / 8, 10);
  });

  it("is blind to case and punctuation but not to a letter", () => {
    expect(englishSimilarity("Big House!", "big house")).toBe(1);
    expect(englishSimilarity("big house", "big mouse")).toBeCloseTo(1 - 1 / 9, 10);
  });
});

describe("quizGrading: finding a word in a sentence", () => {
  it("returns the span of a word that is not at the start", () => {
    expect(findEnglishWordSpan("I like market stalls", "market")).toEqual({ start: 7, end: 13 });
  });

  it("trims the word before matching", () => {
    expect(findEnglishWordSpan("Market day", " market ")).toEqual({ start: 0, end: 6 });
  });

  it("matches a multi-word phrase across any run of spaces", () => {
    expect(findEnglishWordSpan("a big   house here", "big house")).toEqual({ start: 2, end: 13 });
  });

  it("treats regex characters in the word literally", () => {
    expect(findEnglishWordSpan("see a.b now", "a.b")).toEqual({ start: 4, end: 7 });
    expect(findEnglishWordSpan("see axb now", "a.b")).toBeNull();
    expect(findEnglishWordSpan("I like c++ a lot", "c++")).toEqual({ start: 7, end: 10 });
    expect(findEnglishWordSpan("say (hi) now", "(hi)")).toEqual({ start: 4, end: 8 });
  });

  it("returns null for no match and for a blank word even where blanks can match", () => {
    expect(findEnglishWordSpan("hello there", "world")).toBeNull();
    expect(findEnglishWordSpan("a  b", "")).toBeNull();
    expect(findEnglishWordSpan(" ", "   ")).toBeNull();
  });
});

describe("quizGrading: similarity of what was heard", () => {
  it("returns null when nothing usable was heard", () => {
    for (const heard of ["", "   ", "!!!", undefined]) {
      expect(wordSpanSimilarity(heard, "market")).toBeNull();
      expect(singleWordSimilarity(heard, "market")).toBeNull();
    }
  });

  it("scores a short heard phrase against a longer target", () => {
    expect(wordSpanSimilarity("big", "big house")).toBeCloseTo(1 - 6 / 9, 10);
  });

  it("keeps a partial tail from beating a real window", () => {
    // Real windows are "xx yy" and "yy big"; the lone tail "big" must not count.
    const best = wordSpanSimilarity("xx yy big", "big house");
    expect(best).toBeCloseTo(
      Math.max(englishSimilarity("xx yy", "big house"), englishSimilarity("yy big", "big house")),
      10,
    );
  });

  it("only clamps short single words that were not heard exactly", () => {
    expect(wordSpanSimilarity("cat", "cat")).toBe(1);
    expect(wordSpanSimilarity("cot", "cat")).toBe(SPEECH_MATCH_FLOOR / 2);
    // four letters is not short; a long word keeps its real score
    expect(wordSpanSimilarity("cars", "cats")).toBeCloseTo(0.75, 10);
    expect(wordSpanSimilarity("marker", "market")).toBeCloseTo(1 - 1 / 6, 10);
    // a short two-word phrase is not "short" either
    expect(wordSpanSimilarity("a c", "a b")).toBeCloseTo(1 - 1 / 3, 10);
  });

  it("caps extra heard words at a quarter, using the real joined text", () => {
    expect(singleWordSimilarity("market house", "market")).toBe(SPEECH_MATCH_FLOOR / 2);
    expect(singleWordSimilarity("xx yy", "x")).toBeCloseTo(0.2, 10);
  });

  it("counts every word of a multi-word target when sizing the window", () => {
    expect(singleWordSimilarity("big house", "big house")).toBe(1);
    expect(singleWordSimilarity("big house", "big")).toBe(SPEECH_MATCH_FLOOR / 2);
  });
});
