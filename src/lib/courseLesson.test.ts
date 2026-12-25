import { afterEach, describe, expect, it } from "vitest";
import { loadCurriculum } from "../../scripts/curriculum/build-seed.mjs";
import {
  dealTiles,
  isOrderCorrect,
  lessonScore,
  lessonSteps,
  loadLessonDraft,
  saveLessonDraft,
  stepKey,
  wordOptions,
} from "./courseLesson";

const unit = loadCurriculum().units[0];

afterEach(() => localStorage.clear());

describe("the order of a lesson", () => {
  const steps = lessonSteps(unit, 12);
  const kinds = steps.map((s) => s.kind);

  it("asks about the sound before it shows the words", () => {
    expect(kinds.slice(0, 2)).toEqual(["intro", "listen"]);
    expect(kinds.lastIndexOf("question")).toBeLessThan(kinds.indexOf("script"));
  });

  it("quizzes each handful of words right after meeting them, and misses none", () => {
    const first = kinds.indexOf("word");
    expect(kinds.slice(first, first + 10)).toEqual([...Array(5).fill("word"), ...Array(5).fill("wordQuiz")]);
    expect(steps.filter((s) => s.kind === "wordQuiz").map((s) => ("index" in s ? s.index : -1))).toEqual([...Array(12).keys()]);
  });

  it("ends on speaking, and gives each screen a key of its own", () => {
    expect(kinds.at(-1)).toBe("speak");
    expect(new Set(steps.map(stepKey)).size).toBe(steps.length);
  });
});

describe("answers", () => {
  it("scores what was answered, and nothing as zero", () => {
    expect(lessonScore({ a: true, b: false, c: true })).toEqual({ correct: 2, total: 3, percent: 67 });
    expect(lessonScore({})).toEqual({ correct: 0, total: 0, percent: 0 });
  });

  it("never offers a second right answer", () => {
    const w = (id: string, word_english: string, word_arabic: string) => ({ id, word_english, word_arabic });
    const all = [w("1", "bag", "حقيبة"), w("2", "suitcase", "حقيبة"), w("3", "Bag", "كيس"), w("4", "key", "مفتاح"), w("5", "lock", "قفل")];
    for (let i = 0; i < 30; i++) {
      expect(wordOptions(all[0], all).map((o) => o.id).sort()).toEqual(["1", "4", "5"]);
    }
  });

  it("never deals a sentence already in order", () => {
    // A shuffle that changes nothing is the worst case.
    expect(dealTiles("I am here", () => 0.999999)).toEqual(["am", "here", "I"]);
    expect(dealTiles("Hi")).toEqual(["Hi"]);
  });

  it("checks a built sentence word by word", () => {
    const exercise = { type: "order" as const, ar: "س", answer: "She is  at home.", why: "س" };
    expect(isOrderCorrect(exercise, ["She", "is", "at", "home."])).toBe(true);
    expect(isOrderCorrect(exercise, ["She", "at", "is", "home."])).toBe(false);
  });
});

describe("a lesson left halfway", () => {
  it("comes back where it was, and goes once finished", () => {
    saveLessonDraft("x", { step: 7, results: { "question:0": true } });
    expect(loadLessonDraft("x")).toEqual({ step: 7, results: { "question:0": true } });
    saveLessonDraft("x", null);
    expect(loadLessonDraft("x")).toBeNull();
  });

  it("ignores a draft it cannot read", () => {
    for (const bad of ["{", "3", '{"step":"1"}']) {
      localStorage.setItem("ingleezy:course-lesson:x", bad);
      expect(loadLessonDraft("x")).toBeNull();
    }
  });
});
