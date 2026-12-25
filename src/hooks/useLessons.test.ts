import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aLesson, aVocabularyWord, lessonId, wordId } from "@/test/support/factories";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { useLessons } from "./useLessons";

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function render(seed: (backend: SupabaseBackend) => void) {
  const harness = renderHookWithProviders(() => useLessons(), { persona: "free", seed });
  cleanup = harness.cleanup;
  return harness;
}

describe("listing the lessons", () => {
  it("returns the active dialect's lessons in order, with their word counts", async () => {
    const { result } = render(({ db }) => {
      db.seed("lessons", [
        aLesson({ id: lessonId(1), title: "Second", display_order: 2, dialect_module: "Gulf" }),
        aLesson({ id: lessonId(0), title: "First", display_order: 1, dialect_module: "Gulf" }),
        aLesson({ id: lessonId(2), title: "Elsewhere", display_order: 3, dialect_module: "Egyptian" }),
      ]);
      db.seed("vocabulary_words", [
        aVocabularyWord({ id: wordId(0), lesson_id: lessonId(0) }),
        aVocabularyWord({ id: wordId(1), lesson_id: lessonId(0) }),
      ]);
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((l) => [l.name, l.word_count])).toEqual([["First", 2], ["Second", 0]]);
  });

  it("adds the shared English course to every dialect, and leaves out drafts", async () => {
    const { result } = render(({ db }) => {
      db.seed("lessons", [
        aLesson({ id: lessonId(0), title: "Shared", dialect_module: "All" }),
        aLesson({ id: lessonId(1), title: "Draft", dialect_module: "All", status: "draft" }),
      ]);
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((l) => l.name)).toEqual(["Shared"]);
  });

  it("fails rather than returning an empty list", async () => {
    // The dashboard and the curriculum page tell "none yet" from "could not
    // load" by this error.
    const { result } = render(({ db }) => {
      db.seed("lessons", [aLesson()]);
      db.failAlways("lessons", 500);
    });

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 8000 });
    expect(result.current.data).toBeUndefined();
  });
});
