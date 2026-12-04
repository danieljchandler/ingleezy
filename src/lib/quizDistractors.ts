/**
 * Wrong options for a choice question, picked deterministically from a seed.
 */
import { normalizeEnglishWord } from "@/lib/quizGrading";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const random = mulberry32(hashSeed(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const identity = (s: string) => s.trim().toLowerCase();

export function pickDistractors(
  pool: readonly string[],
  answer: string,
  seed: string,
  count = 3,
  normalize: (s: string) => string = identity,
): string[] {
  const taken = new Set<string>([normalize(answer)]);
  const picks: string[] = [];
  for (const candidate of seededShuffle(pool, `${seed}:distractors`)) {
    if (!candidate) continue;
    const key = normalize(candidate);
    if (!key || taken.has(key)) continue;
    taken.add(key);
    picks.push(candidate);
    if (picks.length === count) break;
  }
  return picks;
}

export function buildChoices(
  answer: string,
  pool: readonly string[],
  seed: string,
  count = 4,
  normalize: (s: string) => string = identity,
): string[] {
  const distractors = pickDistractors(pool, answer, seed, count - 1, normalize);
  return seededShuffle([answer, ...distractors], `${seed}:choices`);
}

/**
 * Wrong Arabic meanings for an English target word (`meaning` / `listen`):
 * never the word's own Arabic gloss, and never another card for the same
 * English word.
 */
export function otherMeanings(
  pool: ReadonlyArray<{ arabic: string; english: string }>,
  word: { arabic: string; english: string },
): string[] {
  const ownArabic = identity(word.arabic);
  const ownEnglish = normalizeEnglishWord(word.english);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const other of pool) {
    const key = identity(other.arabic);
    if (!key || key === ownArabic || seen.has(key)) continue;
    if (ownEnglish && normalizeEnglishWord(other.english) === ownEnglish) continue;
    seen.add(key);
    out.push(other.arabic);
  }
  return out;
}

/**
 * Wrong English words for a `word-choice` or `cloze` question: never the
 * target English word, and never another English word that shares the same
 * Arabic gloss.
 */
export function otherEnglishWords(
  pool: ReadonlyArray<{ arabic: string; english: string }>,
  word: { arabic: string; english: string },
): string[] {
  const ownEnglish = normalizeEnglishWord(word.english);
  const ownArabic = identity(word.arabic);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const other of pool) {
    const key = normalizeEnglishWord(other.english);
    if (!key || key === ownEnglish || seen.has(key)) continue;
    if (ownArabic && identity(other.arabic) === ownArabic) continue;
    seen.add(key);
    out.push(other.english);
  }
  return out;
}
