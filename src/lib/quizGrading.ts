import type { Rating } from "@/lib/spacedRepetition";

/**
 * How a quiz answer becomes an FSRS rating (English target for Arabic speakers).
 */

export interface ChoiceOutcome {
  kind: "choice";
  correct: boolean;
  hintUsed?: boolean;
}

export interface SpeechOutcome {
  kind: "speech";
  /** Calibrated 0–100 score. */
  score: number;
  /** Character similarity (0–1) between recognized English and target, or null when nothing recognized. */
  similarity: number | null;
  hintUsed?: boolean;
  reply?: boolean;
}

export type QuizOutcome = ChoiceOutcome | SpeechOutcome;

export const SPEECH_THRESHOLDS = {
  easy: 85,
  good: 70,
  hard: 55,
} as const;

export const SPEECH_MATCH_FLOOR = 0.5;
export const REPLY_WORD_CLEAR = 0.8;
export const SHORT_WORD_LETTERS = 3;

export function normalizeEnglishWord(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}\-—–/\\،؛؟]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = i - 1;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const nextDiag = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + cost);
      diag = nextDiag;
    }
  }
  return prev[b.length];
}

/** Normalized Levenshtein similarity (0..1) on normalized English text. */
export function englishSimilarity(a: string, b: string): number {
  const na = normalizeEnglishWord(a);
  const nb = normalizeEnglishWord(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  return Math.max(0, 1 - levenshtein(na, nb) / maxLen);
}

/** Find the whole-word/phrase span of `word` inside an English `sentence`. */
export function findEnglishWordSpan(
  sentence: string,
  word: string,
): { start: number; end: number } | null {
  const cleanWord = word.trim();
  if (!sentence || !cleanWord) return null;
  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const re = new RegExp(`(^|[^A-Za-z0-9'])(${escaped})(?=$|[^A-Za-z0-9'])`, "i");
  const m = sentence.match(re);
  if (!m || m.index == null) return null;
  const start = m.index + m[1].length;
  return { start, end: start + m[2].length };
}

export function englishSentenceHasWord(sentence: string, word: string): boolean {
  return findEnglishWordSpan(sentence, word) !== null;
}

export function gradeQuizAnswer(outcome: QuizOutcome): Rating {
  if (outcome.kind === "choice") {
    if (!outcome.correct) return "again";
    return outcome.hintUsed ? "hard" : "good";
  }

  if (outcome.similarity != null && outcome.similarity < SPEECH_MATCH_FLOOR) return "again";
  const score = Number.isFinite(outcome.score) ? outcome.score : 0;
  if (score < SPEECH_THRESHOLDS.hard) {
    const wordClearlySaid =
      outcome.reply === true && outcome.similarity != null && outcome.similarity >= REPLY_WORD_CLEAR;
    return wordClearlySaid ? "hard" : "again";
  }
  if (outcome.hintUsed) return "hard";
  if (score >= SPEECH_THRESHOLDS.easy) return "easy";
  if (score >= SPEECH_THRESHOLDS.good) return "good";
  return "hard";
}

/** Closest window of recognized English words to `word`. */
export function wordSpanSimilarity(recognized: string | null | undefined, word: string): number | null {
  const heard = normalizeEnglishWord(recognized ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (heard.length === 0) return null;
  const parts = normalizeEnglishWord(word).split(/\s+/).filter(Boolean);
  const size = Math.max(1, parts.length);
  const windows: string[][] = [];
  if (heard.length <= size) windows.push(heard);
  else for (let start = 0; start + size <= heard.length; start++) windows.push(heard.slice(start, start + size));

  let best = 0;
  for (const window of windows) {
    best = Math.max(best, englishSimilarity(window.join(" "), word));
  }
  const short = size === 1 && normalizeEnglishWord(word).length <= SHORT_WORD_LETTERS;
  return short && best < 1 ? Math.min(best, SPEECH_MATCH_FLOOR / 2) : best;
}

export function singleWordSimilarity(recognized: string | null | undefined, word: string): number | null {
  const heard = normalizeEnglishWord(recognized ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (heard.length === 0) return null;
  const size = Math.max(1, normalizeEnglishWord(word).split(/\s+/).filter(Boolean).length);
  if (heard.length > size) return Math.min(englishSimilarity(heard.join(" "), word), SPEECH_MATCH_FLOOR / 2);
  return wordSpanSimilarity(heard.join(" "), word);
}

export function isCorrectRating(rating: Rating): boolean {
  return rating !== "again";
}
