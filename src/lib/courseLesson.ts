import { sentenceTiles, type LessonContent, type LessonExercise } from "@/lib/lessonContent";

/**
 * The order of a course lesson, as a flat list of screens.
 *
 * Listening comes before reading on purpose: these learners know school English
 * on paper and lose it at speed, so the text of the dialogue is held back until
 * they have tried to answer from the sound alone.
 */
export type LessonStep =
  | { kind: "intro" }
  | { kind: "listen" }
  | { kind: "question"; index: number }
  | { kind: "script" }
  | { kind: "word"; index: number }
  | { kind: "wordQuiz"; index: number }
  | { kind: "grammar" }
  | { kind: "practice"; index: number }
  | { kind: "sound" }
  | { kind: "speak" };

/** Words are met a few at a time and asked straight after, while they are still warm. */
export const WORD_GROUP = 5;

export function lessonSteps(content: LessonContent, wordCount: number): LessonStep[] {
  const steps: LessonStep[] = [{ kind: "intro" }, { kind: "listen" }];
  content.dialogue.questions.forEach((_, index) => steps.push({ kind: "question", index }));
  steps.push({ kind: "script" });
  for (let from = 0; from < wordCount; from += WORD_GROUP) {
    const group = Array.from({ length: Math.min(WORD_GROUP, wordCount - from) }, (_, i) => from + i);
    group.forEach((index) => steps.push({ kind: "word", index }));
    group.forEach((index) => steps.push({ kind: "wordQuiz", index }));
  }
  steps.push({ kind: "grammar" });
  content.grammar.practice.forEach((_, index) => steps.push({ kind: "practice", index }));
  steps.push({ kind: "sound" }, { kind: "speak" });
  return steps;
}

/** Which answers count towards the score, keyed so a step answered again replaces itself. */
export type LessonResults = Record<string, boolean>;

export const stepKey = (step: LessonStep): string => ("index" in step ? `${step.kind}:${step.index}` : step.kind);

export function lessonScore(results: LessonResults): { correct: number; total: number; percent: number } {
  const all = Object.values(results);
  const correct = all.filter(Boolean).length;
  return { correct, total: all.length, percent: all.length ? Math.round((correct / all.length) * 100) : 0 };
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

interface QuizWord {
  id: string;
  word_english: string;
  word_arabic: string;
}

/**
 * The right word and up to three others. Two words with the same meaning are
 * never offered together, because then both would be right.
 */
export function wordOptions<T extends QuizWord>(word: T, all: readonly T[], random: () => number = Math.random): T[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const others: T[] = [];
  for (const other of shuffled(all, random)) {
    if (others.length === 3) break;
    const clash = [word, ...others].some(
      (w) => w.id === other.id || same(w.word_arabic, other.word_arabic) || same(w.word_english, other.word_english),
    );
    if (!clash) others.push(other);
  }
  return shuffled([word, ...others], random);
}

/** The tiles of a sentence, dealt so they never come out already in order. */
export function dealTiles(sentence: string, random: () => number = Math.random): string[] {
  const tiles = sentenceTiles(sentence);
  if (new Set(tiles).size < 2) return tiles;
  for (let i = 0; i < 20; i++) {
    const dealt = shuffled(tiles, random);
    if (dealt.join(" ") !== tiles.join(" ")) return dealt;
  }
  return [...tiles.slice(1), tiles[0]];
}

export const isOrderCorrect = (exercise: Extract<LessonExercise, { type: "order" }>, built: string[]): boolean =>
  built.join(" ") === sentenceTiles(exercise.answer).join(" ");

// ── A lesson in progress, kept on the device ─────────────────────────────────

export interface LessonDraft {
  step: number;
  results: LessonResults;
}

const draftKey = (lessonId: string) => `ingleezy:course-lesson:${lessonId}`;

export function loadLessonDraft(lessonId: string): LessonDraft | null {
  try {
    const raw = JSON.parse(localStorage.getItem(draftKey(lessonId)) ?? "null") as Partial<LessonDraft> | null;
    if (!raw || typeof raw.step !== "number" || !raw.results || typeof raw.results !== "object") return null;
    return { step: raw.step, results: raw.results };
  } catch {
    return null;
  }
}

export function saveLessonDraft(lessonId: string, draft: LessonDraft | null): void {
  try {
    if (draft) localStorage.setItem(draftKey(lessonId), JSON.stringify(draft));
    else localStorage.removeItem(draftKey(lessonId));
  } catch {
    // Private mode: the lesson still runs, it just starts over next time.
  }
}
