import { waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { aLesson, aVocabularyWord, lessonId, wordId } from "@/test/support/factories";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useAllWords } from "./useAllWords";

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

it("puts the course's words last, in the order it teaches them, in the learner's Arabic", async () => {
  const { result, ...harness } = renderHookWithProviders(() => useAllWords(true), {
    persona: "free",
    seed: ({ db }) => {
      db.seed("lessons", [
        aLesson({ id: lessonId(1), display_order: 2, dialect_module: "All" }),
        aLesson({ id: lessonId(0), display_order: 1, dialect_module: "All" }),
      ]);
      db.seed("vocabulary_words", [
        aVocabularyWord({ id: wordId(3), word_english: "later", lesson_id: lessonId(1), display_order: 0, dialect_module: "All" }),
        aVocabularyWord({ id: wordId(2), word_english: "second", lesson_id: lessonId(0), display_order: 1, dialect_module: "All" }),
        aVocabularyWord({ id: wordId(1), word_english: "first", word_arabic: "الآن", glosses: { Gulf: "الحين" }, lesson_id: lessonId(0), display_order: 0, dialect_module: "All" }),
        aVocabularyWord({ id: wordId(4), word_english: "loose", dialect_module: "Gulf" }),
        aVocabularyWord({ id: wordId(5), word_english: "elsewhere", dialect_module: "Egyptian" }),
      ]);
    },
  });
  cleanup = harness.cleanup;
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data?.map((w) => w.word_english)).toEqual(["loose", "first", "second", "later"]);
  expect(result.current.data?.[1].word_arabic).toBe("الحين");
});
