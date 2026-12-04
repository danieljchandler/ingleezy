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
    expect(
      whyNotQuestion({ format: "cloze-hint", picked: "pen", answer: "book", meaning: "كتاب" }),
    ).toContain("في هذه الجملة");
    expect(
      whyNotQuestion({ format: "story-choice", picked: "pen", answer: "book", meaning: "كتاب" }),
    ).toContain("في هذه الفقرة");
    expect(
      whyNotQuestion({ format: "meaning", word: "book", picked: "قلم", pickedWord: null, meaning: "كتاب" }),
    ).toContain("كيف أفرّق بينهما؟");
    expect(
      whyNotQuestion({ format: "listen", word: "book", picked: "قلم", meaning: "كتاب" }),
    ).toContain("سمعت «book»");
    expect(
      whyNotQuestion({ format: "picture-choice", word: "book", picked: "قلم", pickedWord: "pen", meaning: "كتاب" }),
    ).toContain("صورة «قلم»");
    expect(
      whyNotQuestion({ format: "word-choice", picked: "pen", answer: "book", meaning: "كتاب" }),
    ).toContain("لماذا ليست «pen»؟");
    expect(
      whyNotQuestion({ format: "reply-choice", line: "How are you?", picked: "Goodbye", answer: "I am fine" }),
    ).toContain("لماذا لا يناسب «Goodbye» هنا؟");
  });
});
