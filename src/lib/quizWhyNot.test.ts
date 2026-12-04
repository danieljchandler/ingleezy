import { describe, expect, it } from "vitest";
import { whyNotQuestion } from "./quizWhyNot";

describe("quizWhyNot", () => {
  it("builds simple MSA questions for wrong picks in English review", () => {
    expect(
      whyNotQuestion({ format: "cloze", picked: "house", answer: "market", meaning: "سوق" }),
    ).toContain("لماذا لا تناسب «house» هنا؟");
    expect(
      whyNotQuestion({ format: "listen", word: "ship", picked: "خروف", pickedWord: "sheep", meaning: "سفينة" }),
    ).toContain("كيف أميّز بينهما سماعاً؟");
    expect(
      whyNotQuestion({ format: "word-choice", picked: "house", pickedMeaning: "بيت", answer: "market", meaning: "سوق" }),
    ).toContain("لماذا ليست «house»؟");
  });
});
