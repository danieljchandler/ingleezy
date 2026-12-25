import { waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { aVocabularyWord, aWordReview, wordId } from "@/test/support/factories";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useDueWords } from "./useReview";

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

it("reviews a course word only once its lesson has introduced it", async () => {
  const { result, ...harness } = renderHookWithProviders(() => useDueWords(), {
    persona: "free",
    seed: ({ db }) => {
      db.seed("vocabulary_words", [
        aVocabularyWord({ id: wordId(1), word_english: "met", word_arabic: "الآن", glosses: { Gulf: "الحين" }, dialect_module: "All" }),
        aVocabularyWord({ id: wordId(2), word_english: "not met", dialect_module: "All" }),
        aVocabularyWord({ id: wordId(3), word_english: "outside the course", dialect_module: "Gulf" }),
      ]);
      db.seed("word_reviews", [aWordReview({ word_id: wordId(1) })]);
    },
  });
  cleanup = harness.cleanup;
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const words = result.current.data!;
  expect(words.map((w) => w.word_english).sort()).toEqual(["met", "outside the course"]);
  expect(words.find((w) => w.word_english === "met")?.word_arabic).toBe("الحين");
});
