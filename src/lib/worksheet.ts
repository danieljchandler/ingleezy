/**
 * A printable worksheet out of the learner's saved words. Built here, with no
 * model call: everything on it is already on their cards.
 *
 * The words are split in two. The first part is on the page in English, to
 * match, find, trace and put in sentences; the second is asked for by meaning
 * only, so no other exercise may print its English.
 */

/** The parts of a saved word the sheet uses. */
export interface WorksheetWord {
  word_english: string;
  word_arabic: string;
  sentence_english?: string | null;
}

export interface WorksheetGap {
  before: string;
  answer: string;
  after: string;
}

export interface WordSearch {
  /** Rows of capital letters, all the same length. */
  grid: string[][];
  /** Each hidden word with its meaning and the cells it covers, as [row, column]. */
  hidden: Array<{ english: string; arabic: string; cells: Array<[number, number]> }>;
}

export interface Worksheet {
  /** `order[k]` is the word whose meaning stands beside letter k. */
  match: { words: WorksheetWord[]; order: number[] };
  gaps: { bank: string[]; items: WorksheetGap[] } | null;
  search: WordSearch | null;
  trace: string[];
  translate: WorksheetWord[];
}

/** Fewer than this is not a worksheet. */
export const MIN_WORKSHEET_WORDS = 4;
/** What fits on two pages. */
export const MAX_WORKSHEET_WORDS = 14;
const MAX_MATCH = 8;
const MAX_GAPS = 6;
const MIN_GAPS = 3;
const MAX_TRACE = 5;
const MAX_HIDDEN = 8;
const MIN_HIDDEN = 3;
const GRID = 12;
/** Letters for the empty cells. Without U, I and X chance does not spell anything rude. */
const FILLER = "AABCDEEFGHJKLMNOOPQRSTVWYZ";

/** A small repeatable generator, so one seed is always one sheet. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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

/**
 * Words a sheet can use: English with a meaning, each word and each meaning
 * once. Two words with one meaning would give the matching two right answers.
 */
export function usableWords<T extends WorksheetWord>(words: readonly T[]): T[] {
  const seen = new Set<string>();
  return words.filter((word) => {
    const english = word.word_english?.trim().toLowerCase() ?? "";
    const arabic = word.word_arabic?.trim() ?? "";
    if (!/^[a-z]/.test(english) || english.length > 32 || !arabic || arabic.length > 60) return false;
    if (seen.has(english) || seen.has(arabic)) return false;
    seen.add(english).add(arabic);
    return true;
  });
}

/** The word's own sentence with the word taken out, or null when it is not in it as saved. */
export function gapIn(word: WorksheetWord): WorksheetGap | null {
  const sentence = word.sentence_english?.replace(/\s+/g, " ").trim() ?? "";
  const target = word.word_english.trim();
  if (sentence.length > 110 || sentence.split(" ").length < target.split(" ").length + 2) return null;
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hits = [...sentence.matchAll(new RegExp(`(?<![A-Za-z'’-])${escaped}(?![A-Za-z'’-])`, "gi"))];
  // Said twice, the second one gives the answer away.
  if (hits.length !== 1) return null;
  const at = hits[0].index;
  return { before: sentence.slice(0, at), answer: hits[0][0], after: sentence.slice(at + hits[0][0].length) };
}

/** Across, down, and down to the right: the directions English is read in. */
const DIRECTIONS = [[0, 1], [1, 0], [1, 1]] as const;

export function buildWordSearch(words: readonly WorksheetWord[], random: () => number): WordSearch | null {
  const grid: Array<Array<string | null>> = Array.from({ length: GRID }, () => Array<string | null>(GRID).fill(null));
  const hidden: WordSearch["hidden"] = [];
  const candidates = words
    .map((word) => ({ word, letters: word.word_english.trim().toUpperCase() }))
    .filter(({ letters }) => /^[A-Z]{3,10}$/.test(letters))
    // The longest first, while there is room for them.
    .sort((a, b) => b.letters.length - a.letters.length);

  for (const { word, letters } of candidates) {
    if (hidden.length === MAX_HIDDEN) break;
    // One inside another ("car" in "carpet") would be there twice.
    if (hidden.some((h) => h.english.toUpperCase().includes(letters))) continue;
    for (let attempt = 0; attempt < 80; attempt++) {
      const [dr, dc] = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)];
      const row = Math.floor(random() * (GRID - dr * (letters.length - 1)));
      const col = Math.floor(random() * (GRID - dc * (letters.length - 1)));
      const cells = [...letters].map((_, i): [number, number] => [row + dr * i, col + dc * i]);
      if (!cells.every(([r, c], i) => grid[r][c] === null || grid[r][c] === letters[i])) continue;
      cells.forEach(([r, c], i) => (grid[r][c] = letters[i]));
      hidden.push({ english: word.word_english.trim(), arabic: word.word_arabic.trim(), cells });
      break;
    }
  }
  if (hidden.length < MIN_HIDDEN) return null;
  return {
    grid: grid.map((row) => row.map((letter) => letter ?? FILLER[Math.floor(random() * FILLER.length)])),
    hidden: shuffled(hidden, random),
  };
}

/** Null when there are too few usable words for a sheet. */
export function buildWorksheet(saved: readonly WorksheetWord[], seed: number): Worksheet | null {
  const words = usableWords(saved).slice(0, MAX_WORKSHEET_WORDS);
  if (words.length < MIN_WORKSHEET_WORDS) return null;
  const random = seeded(seed);

  const mixed = shuffled(words, random);
  const shown = mixed.length < 7 ? mixed.length : Math.min(MAX_MATCH, mixed.length - 3);
  const match = mixed.slice(0, shown);
  const translate = mixed.slice(shown);

  // Never "1 is a, 2 is b": that sheet needs no English.
  let order = shuffled(match.map((_, i) => i), random);
  if (order.every((value, i) => value === i)) order = [...order.slice(1), order[0]];

  const isAsked = (text: string) =>
    translate.some((word) => text.toLowerCase().includes(word.word_english.trim().toLowerCase()));
  const gaps = match
    .map(gapIn)
    .filter((gap): gap is WorksheetGap => gap !== null && !isAsked(gap.before) && !isAsked(gap.after))
    .slice(0, MAX_GAPS);

  return {
    match: { words: match, order },
    gaps: gaps.length >= MIN_GAPS ? { items: gaps, bank: shuffled(gaps.map((g) => g.answer.toLowerCase()), random) } : null,
    search: buildWordSearch(match, random),
    trace: match.map((word) => word.word_english.trim()).filter((word) => word.length <= 14).slice(0, MAX_TRACE),
    translate,
  };
}

export type WorksheetPick = "hard" | "recent";

/** Which saved words go on the sheet: the ones that keep slipping, or the newest. */
export function pickForWorksheet<
  T extends WorksheetWord & { created_at: string; next_review_at: string; difficulty: number; lapses?: number },
>(words: readonly T[], pick: WorksheetPick, turn = 0): T[] {
  const ordered = usableWords(
    [...words].sort((a, b) =>
      pick === "recent"
        ? b.created_at.localeCompare(a.created_at)
        : (b.lapses ?? 0) - (a.lapses ?? 0) || b.difficulty - a.difficulty || a.next_review_at.localeCompare(b.next_review_at),
    ),
  );
  // "Another sheet" moves on to the next words while there are enough of them.
  const sheets = Math.max(1, Math.floor(ordered.length / MAX_WORKSHEET_WORDS));
  const start = (turn % sheets) * MAX_WORKSHEET_WORDS;
  return ordered.slice(start, start + MAX_WORKSHEET_WORDS);
}

/** a, b, c… for the meanings in the matching. */
export const optionLetter = (index: number): string => String.fromCharCode(97 + index);
