import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isMissingQuizColumn,
  markQuizColumnsMissing,
  quizColumnsAvailable,
  quizRatingFields,
  resetQuizColumnsForTests,
  withoutQuizFields,
} from "./quizRatingFields";

beforeEach(() => {
  resetQuizColumnsForTests();
  localStorage.clear();
});

afterEach(() => {
  resetQuizColumnsForTests();
  localStorage.clear();
});

describe("quizRatingFields", () => {
  it("stamps quiz format, step and timestamp when asked, and nulls for flipcards", () => {
    expect(quizRatingFields({ format: "cloze", step: 2 }, "2026-10-01T12:00:00Z")).toEqual({
      last_quiz_format: "cloze",
      last_quiz_step: 2,
      last_quiz_at: "2026-10-01T12:00:00Z",
    });
    expect(quizRatingFields(null, "2026-10-01T12:00:00Z")).toEqual({
      last_quiz_format: null,
      last_quiz_step: null,
      last_quiz_at: null,
    });
  });

  it("strips fields and marks missing on column error", () => {
    expect(withoutQuizFields({ ease_factor: 3, last_quiz_format: "cloze" })).toEqual({ ease_factor: 3 });
    expect(isMissingQuizColumn({ code: "PGRST204", message: "last_quiz_step missing" })).toBe(true);
    const now = Date.now();
    markQuizColumnsMissing(now);
    expect(quizColumnsAvailable(now + 1000)).toBe(false);
    expect(quizRatingFields({ format: "cloze", step: 2 }, "2026-10-01T12:00:00Z", now + 1000)).toEqual({});
  });
});
