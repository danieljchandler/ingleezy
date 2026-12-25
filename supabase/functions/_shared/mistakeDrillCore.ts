/**
 * The mistake drill's rules: which of a learner's errors can be drilled, what
 * each exercise asks, and when an answer is right.
 *
 * Exercises are built from the error itself, so they are the learner's own
 * mistake and not a similar one. The model only adds what the row does not
 * hold: the Arabic meaning, a situation, a reason, and one more wrong option.
 * Checking is plain comparison, so the page marks an answer at once and the
 * server marks the same answer the same way.
 *
 * Pure: no I/O, so the browser imports it too.
 */
import { normalizeEnglish } from "./englishMatch.ts";

/** The columns the drill reads from `learner_errors`. */
export interface DrillErrorRow {
  source: string;
  target_text: string;
  produced_text: string | null;
  error_kind: string;
  detail?: unknown;
}

export interface DrillError {
  /** Correct English. */
  target: string;
  /** The learner's own wrong version, when it is on record. */
  said: string | null;
  kind: string;
  count: number;
  /** Why it was wrong, in the dialect, when the first correction explained it. */
  why: string | null;
}

export type ProduceKind = "gap" | "build" | "type";

export interface DrillChoice {
  text: string;
  correct: boolean;
  /** This wrong option is what the learner said. */
  yours?: boolean;
}

export interface DrillCard extends DrillError {
  meaning: string;
  situation: string;
  /** Empty when there is no wrong version to set beside the right one. */
  choices: DrillChoice[];
  produce: ProduceKind;
  /** For "gap": the sentence around the missing word or two. */
  gap?: { before: string; answer: string; after: string };
  /** For "build": the target's words, out of order. */
  tiles?: string[];
}

/** What the model adds to one error, already validated. */
export interface DrillExtras {
  meaning: string;
  situation: string;
  why: string;
  distractor: string | null;
}

export const MAX_DRILL_CARDS = 5;
/** Long enough for a spoken sentence; a paragraph is not a drill. */
export const MAX_TARGET_WORDS = 14;
const MAX_BUILD_WORDS = 9;

/** Errors of the mouth. Typing the word right does not show it can be said. */
const SPOKEN_SOURCES = new Set(["pronunciation", "shadow", "set_phrase_voice"]);
/** Mistakes that the usual comparison throws away, so these compare as written. */
const EXACT_KINDS = new Set(["capitalization", "punctuation"]);

const words = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);
const tidy = (text: unknown): string => (typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "");

const CONTRACTIONS: ReadonlyArray<[RegExp, string]> = [
  [/\bwon't\b/g, "will not"],
  [/\bcan't\b|\bcannot\b/g, "can not"],
  [/n't\b/g, " not"],
  [/'re\b/g, " are"],
  [/'ve\b/g, " have"],
  [/'ll\b/g, " will"],
  [/\bi'm\b/g, "i am"],
];

const plain = (text: string): string =>
  CONTRACTIONS.reduce((out, [from, to]) => out.replace(from, to), normalizeEnglish(text));

/** Whether an answer is the target: spelling counts, case and punctuation only when they were the mistake. */
export function isRightAnswer(answer: string, target: string, kind = "other"): boolean {
  if (EXACT_KINDS.has(kind)) return tidy(answer).replace(/[’‘]/g, "'") === tidy(target).replace(/[’‘]/g, "'");
  const given = plain(answer);
  return given !== "" && given === plain(target);
}

/** Whether an error can be put right by writing it. */
export function isDrillable(error: { sources: readonly string[]; target: string; kind: string }): boolean {
  return (
    error.kind !== "mispronunciation" &&
    error.sources.some((source) => !SPOKEN_SOURCES.has(source)) &&
    /[A-Za-z]/.test(error.target) &&
    words(error.target).length <= MAX_TARGET_WORDS
  );
}

/** The reason kept with an error, wherever its scorer put it. */
export function whyFrom(detail: unknown): string | null {
  if (!detail || typeof detail !== "object") return null;
  const { explanation, tips } = detail as { explanation?: unknown; tips?: unknown };
  return tidy(explanation) || (Array.isArray(tips) ? tidy(tips[0]) : "") || null;
}

/** Unresolved rows, newest first, as one entry per target: the most repeated first. */
export function groupDrillErrors(rows: readonly DrillErrorRow[]): DrillError[] {
  const byTarget = new Map<string, DrillError & { sources: string[] }>();
  for (const row of rows) {
    // Kept as stored: this text is how the row is found again.
    const target = row.target_text?.trim();
    if (!target) continue;
    const said = tidy(row.produced_text);
    const seen = byTarget.get(target) ?? {
      target, said: null, kind: row.error_kind || "other", count: 0, why: null, sources: [],
    };
    seen.count += 1;
    seen.sources.push(row.source);
    // A version that marks as right is the recogniser's doing, not a mistake.
    if (!seen.said && said && !isRightAnswer(said, target, seen.kind)) seen.said = said;
    seen.why ??= whyFrom(row.detail);
    byTarget.set(target, seen);
  }
  return [...byTarget.values()]
    .filter(isDrillable)
    .sort((a, b) => b.count - a.count)
    .map(({ sources: _sources, ...error }) => error);
}

/**
 * The part of the target the learner got wrong, as a gap: what is left between
 * the shared beginning and the shared end. Null when nothing is missing (they
 * added a word), or when the gap would be most of the sentence.
 */
export function gapFor(target: string, said: string | null): DrillCard["gap"] | null {
  if (!said) return null;
  const right = words(target);
  const wrong = words(said);
  const same = (a: string, b: string) => normalizeEnglish(a) === normalizeEnglish(b);
  let start = 0;
  while (start < right.length && start < wrong.length && same(right[start], wrong[start])) start++;
  let end = 0;
  while (
    end < right.length - start && end < wrong.length - start &&
    same(right[right.length - 1 - end], wrong[wrong.length - 1 - end])
  ) end++;
  const missing = right.slice(start, right.length - end);
  if (missing.length === 0 || missing.length > 2 || right.length < missing.length + 2) return null;
  return {
    before: right.slice(0, start).join(" "),
    answer: missing.join(" "),
    after: right.slice(right.length - end).join(" "),
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One error as a card. `index` only alternates the kinds, so a drill is not one exercise five times. */
export function buildDrillCard(
  error: DrillError,
  extras: DrillExtras,
  index: number,
  random: () => number = Math.random,
): DrillCard {
  const { target, said, kind } = error;
  const choices: DrillChoice[] = [{ text: target, correct: true }];
  if (said) choices.push({ text: said, correct: false, yours: true });
  const { distractor } = extras;
  if (distractor && !choices.some((c) => isRightAnswer(distractor, c.text, kind))) {
    choices.push({ text: distractor, correct: false });
  }

  const gap = kind === "word_order" || EXACT_KINDS.has(kind) ? null : gapFor(target, said);
  const count = words(target).length;
  const canBuild = !EXACT_KINDS.has(kind) && kind !== "spelling" && count >= 4 && count <= MAX_BUILD_WORDS;
  const produce: ProduceKind =
    gap && (!canBuild || index % 2 === 0) ? "gap" : canBuild ? "build" : "type";

  let tiles: string[] | undefined;
  if (produce === "build") {
    tiles = shuffled(words(target), random);
    if (tiles.join(" ") === words(target).join(" ")) tiles = [...tiles.slice(1), tiles[0]];
  }

  return {
    ...error,
    why: error.why ?? (extras.why || null),
    meaning: extras.meaning,
    situation: extras.situation,
    choices: choices.length > 1 ? shuffled(choices, random) : [],
    produce,
    ...(produce === "gap" && gap ? { gap } : {}),
    ...(tiles ? { tiles } : {}),
  };
}

const ARABIC = /[\u0621-\u064A]/;

/** The model's additions, keyed by the number each error was given. Anything unusable is left out. */
export function parseDrillExtras(output: unknown): Map<number, DrillExtras> {
  const list = (output as { cards?: unknown } | null)?.cards;
  const out = new Map<number, DrillExtras>();
  if (!Array.isArray(list)) return out;
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const { n, meaning_ar, situation_ar, why_ar, distractor_en } = raw as Record<string, unknown>;
    const meaning = tidy(meaning_ar).slice(0, 200);
    if (typeof n !== "number" || out.has(n) || !ARABIC.test(meaning)) continue;
    const situation = tidy(situation_ar).slice(0, 240);
    const why = tidy(why_ar).slice(0, 300);
    const distractor = tidy(distractor_en);
    out.set(n, {
      meaning,
      situation: ARABIC.test(situation) ? situation : "",
      why: ARABIC.test(why) ? why : "",
      distractor: /[A-Za-z]/.test(distractor) && !ARABIC.test(distractor) && distractor.length <= 160 ? distractor : null,
    });
  }
  return out;
}

export interface DrillResult {
  target: string;
  /** The learner's written answer, as a whole sentence. */
  answer: string;
}

/** The results a page sent back, bounded, first answer per target. */
export function parseDrillResults(value: unknown): DrillResult[] {
  if (!Array.isArray(value)) return [];
  const seen = new Map<string, DrillResult>();
  for (const raw of value.slice(0, MAX_DRILL_CARDS)) {
    const { target: sent, answer: written } = (raw ?? {}) as { target?: unknown; answer?: unknown };
    const target = typeof sent === "string" ? sent.trim() : "";
    const answer = tidy(written);
    if (!target || target.length > 400 || seen.has(target)) continue;
    seen.set(target, { target, answer: answer.slice(0, 400) });
  }
  return [...seen.values()];
}

/** The grammar rung an error kind belongs to, for the mastery ladder the grammar drills use. */
export const GRAMMAR_RUNG: Readonly<Record<string, "articles" | "prepositions" | "verb-conjugation" | "sentence-structure">> = {
  article: "articles",
  preposition: "prepositions",
  verb_tense: "verb-conjugation",
  word_order: "sentence-structure",
};
