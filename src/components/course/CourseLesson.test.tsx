import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCurriculum } from "../../../scripts/curriculum/build-seed.mjs";
import type { TopicWithWords } from "@/hooks/useTopic";
import { lessonSteps, loadLessonDraft, saveLessonDraft } from "@/lib/courseLesson";
import type { LessonContent } from "@/lib/lessonContent";
import { aLessonProgress, lessonId, wordId } from "@/test/support/factories";
import { renderWithProviders, type HarnessOptions } from "@/test/support/react/harness";
import { CourseLesson } from "./CourseLesson";

vi.mock("@/lib/lessonVoice", () => ({ sayLine: vi.fn().mockResolvedValue(undefined), stopSaying: vi.fn() }));

const unit = loadCurriculum().units[0];
const content = unit as unknown as LessonContent;
const LESSON = lessonId(0);
const lesson = {
  id: LESSON,
  name: unit.title,
  name_arabic: unit.titleAr,
  words: unit.words.map((w, i) => ({ id: wordId(i), word_english: w.en, word_arabic: w.ar, example_english: w.ex, example_arabic: w.exAr })),
} as unknown as TopicWithWords;
const steps = lessonSteps(content, lesson.words.length);
const stepAt = (kind: string) => steps.findIndex((s) => s.kind === kind);

let cleanup: (() => void) | undefined;
beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  cleanup?.();
  localStorage.clear();
});

function open(options: HarnessOptions = {}) {
  const harness = renderWithProviders(<CourseLesson lesson={lesson} content={content} />, options);
  cleanup = harness.cleanup;
  return harness;
}
const go = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

describe("a course lesson", () => {
  it("hides the dialogue's words until the learner has answered from the sound", async () => {
    open();
    await go("ابدأ");
    expect(screen.getByText("اسمع أولاً")).toBeInTheDocument();
    expect(screen.queryByText(content.dialogue.lines[0].en)).not.toBeInTheDocument();
    await go("تابع");
    const [first] = content.dialogue.questions;
    expect(screen.queryByRole("button", { name: "تابع" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(first.options[first.answer]));
    expect(await screen.findByText("صحيح!")).toBeInTheDocument();
    expect(loadLessonDraft(LESSON)?.results).toEqual({ "question:0": true });
  });

  it("opens where this device left it", async () => {
    saveLessonDraft(LESSON, { step: stepAt("grammar"), results: {} });
    open();
    expect(await screen.findByText(content.grammar.examples[0].en)).toBeInTheDocument();
  });

  it("opens where another device left it, and does not overwrite that with the start", async () => {
    const at = stepAt("grammar");
    const { backend } = open({
      persona: "free",
      seed: ({ db }) => db.seed("lesson_progress", [aLessonProgress({ lesson_id: LESSON, last_word_index: at, words_seen: at + 1, words_total: steps.length })]),
    });
    expect(await screen.findByText(content.grammar.examples[0].en)).toBeInTheDocument();
    expect(backend.db.rows("lesson_progress")[0].last_word_index).toBe(at);
  });

  it("explains the grammar in the learner's dialect, with the simple Arabic one tap away", async () => {
    saveLessonDraft(LESSON, { step: stepAt("grammar"), results: {} });
    open();
    const { Gulf } = content.dialects!;
    // English inside a line is split into its own runs, so match on the whole text.
    const page = () => document.body.textContent ?? "";
    await screen.findByRole("button", { name: "خليجي", pressed: true });
    expect(page()).toContain(Gulf!.mistake);
    await go("فصحى");
    expect(page()).toContain(content.grammar.mistake.why);
    expect(page()).not.toContain(Gulf!.mistake);
    // Remembered on the next screen that explains something.
    expect(localStorage.getItem("ingleezy:explainIn")).toBe("fusha");
  });

  it("puts an answered word into the learner's review", async () => {
    saveLessonDraft(LESSON, { step: stepAt("wordQuiz"), results: {} });
    const { backend } = open({ persona: "free", seed: ({ db }) => db.seed("word_reviews", []) });
    const word = lesson.words[0];
    await screen.findByText(word.word_arabic);
    fireEvent.click(screen.getByText(word.word_english));
    await waitFor(() => expect(backend.db.rows("word_reviews").map((r) => r.word_id)).toEqual([word.id]));
  });

  it("finishes with a score, the missed words and something to try today", async () => {
    saveLessonDraft(LESSON, { step: steps.length - 1, results: { "wordQuiz:0": false, "wordQuiz:1": true } });
    const { backend } = open({ persona: "free", seed: ({ db }) => db.seed("lesson_progress", []) });
    await go("أنهِ الدرس");
    expect(await screen.findByText("50%")).toBeInTheDocument();
    expect(screen.getByText(lesson.words[0].word_english)).toBeInTheDocument();
    expect(screen.queryByText(lesson.words[1].word_english)).not.toBeInTheDocument();
    expect(screen.getByText(content.tryIt[0])).toBeInTheDocument();
    expect(loadLessonDraft(LESSON)).toBeNull();
    await waitFor(() => expect(backend.db.rows("lesson_progress")[0]).toMatchObject({ status: "completed", best_score: 50 }));
  });
});
