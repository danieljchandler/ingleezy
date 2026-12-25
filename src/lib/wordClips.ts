import type { TranscriptLine } from "@/types/transcript";
import { splitTranscriptLines } from "@/lib/onScreenText";

/**
 * Word Clips (/clips): which English words to teach from the transcripts the
 * app already has, and which seconds of which clips to teach them from.
 *
 * Pure, and no AI call: everything here is read out of published
 * `transcript_lines`. The hard part is a word's meaning. The pipeline stores
 * no per-word gloss for English clips, only `literal`: the line word for word
 * in Arabic, in the English order. That can be read by position, but only
 * where the two have the same number of words, and even then one line can line
 * up by accident. So a meaning is believed when the clip's own word list
 * says it, when two lines agree on it, or when a short line's natural
 * translation uses the same word. A word without such a meaning is left out:
 * a wrong meaning costs a learner more than a missing word.
 */

export interface ClipVideo {
  id: string;
  title: string;
  platform: string;
  embed_url: string | null;
  source_url: string | null;
  thumbnail_url?: string | null;
  cefr_level?: string | null;
  difficulty?: string | null;
  transcript_lines: unknown;
  vocabulary?: unknown;
}

export interface ClipMoment {
  videoId: string;
  /** The words as spoken, whole line. */
  english: string;
  /** The line's dialect translation, empty when it has none. */
  arabic: string;
  /** The form of the word in this line ("runs"), for highlighting. */
  surface: string;
  /** What to play: 3 to 8 seconds around the word. */
  startMs: number;
  endMs: number;
}

export interface ClipWord {
  word: string;
  meaning: string;
  /** One per video, best first, three at most. */
  moments: ClipMoment[];
}

export const MIN_MOMENT_MS = 3000;
export const MAX_MOMENT_MS = 8000;
/** A longer line cannot be cut to a moment without guessing where the word is. */
const MAX_LINE_MS = 12000;
const MAX_MOMENTS = 3;
export const SESSION_WORDS = 8;
/** The check needs a right answer and two others. */
export const MIN_CLIP_WORDS = 3;

/** Words every learner here already has, or that mean nothing on their own. */
export const COMMON_ENGLISH = new Set(
  (
    "a an the and or but if so as at by for from in into of off on onto out over to up down with without about after before " +
    "i you he she it we they me him her us them my your his its our their mine yours this that these those there here " +
    "am is are was were be been being do does did done doing have has had having will would can could shall should may might must " +
    "not no yes yeah yep nope ok okay oh um uh hmm wow hey hi hello bye please thanks thank what who whom whose which when where why how " +
    "all any some every each both few many much more most other another such than then too very just only also even still again now " +
    "one two three four five six seven eight nine ten get got go goes going gone went come came like know say said let make made see " +
    "thing things something anything nothing everything someone anyone everyone lot kind really well gonna wanna gotta because while"
  ).split(" "),
);

const ARTICLES = new Set(["a", "an", "the"]);

/** The words of an English line, punctuation dropped and case kept. */
export function englishWords(text: string): string[] {
  return text.replace(/[’]/g, "'").match(/[A-Za-z]+(?:['-][A-Za-z]+)*|\d+/g) ?? [];
}

/**
 * What an English word may be a form of, itself first: "stories" is also
 * "story". Regular endings only.
 */
function baseForms(word: string): string[] {
  const w = word.toLowerCase();
  const out = [w];
  if (/[^aeiou](ies|ied)$/.test(w)) out.push(`${w.slice(0, -3)}y`);
  else if (/(s|x|z|ch|sh|o)es$/.test(w)) out.push(w.slice(0, -2));
  if (/[^s]s$/.test(w) && w.length > 3) out.push(w.slice(0, -1));
  const stem = /^(.{2,})(?:ed|ing)$/.exec(w)?.[1];
  if (stem) {
    out.push(`${stem}e`);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) out.push(stem.slice(0, -1));
    // One short syllable doubles its last letter ("stopped"), so a single one
    // means an e was dropped: "cared" is "care", never "car".
    if (!/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(stem)) out.push(stem);
  }
  return out;
}

/** Whether two English words are the same word in different regular forms. */
export function sameWord(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x === y || baseForms(x).includes(y) || baseForms(y).includes(x);
}

const DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;

/** An Arabic word for comparing: marks, ا forms, and the article and conjunction dropped. */
export function arabicKey(text: string): string {
  return text
    .replace(DIACRITICS, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/^و(?=ال)/, "")
    .replace(/^ال(?=.{2})/, "")
    .trim();
}

const arabicWords = (text: string): string[] => text.match(/[\u0621-\u065F\u0670\u0640\u0671-\u06D3]+/g) ?? [];

/**
 * Each English word's place in the word-for-word line, or an empty map when
 * the two cannot be laid side by side. Arabic writes "the" as part of the
 * noun, so the line may match with the articles or without them.
 */
export function alignLiteral(english: string, literal: string | null | undefined): Map<number, string> {
  const en = englishWords(english);
  const ar = arabicWords(literal ?? "");
  const out = new Map<number, string>();
  if (ar.length === 0) return out;
  const content = en.map((_, i) => i).filter((i) => !ARTICLES.has(en[i].toLowerCase()));
  // Equal both ways only when there is no article, and then they agree.
  const order = content.length === ar.length ? content : en.length === ar.length ? en.map((_, i) => i) : [];
  order.forEach((position, k) => out.set(position, ar[k]));
  return out;
}

/** The span to play for the `index`th of `count` words in a line, or null when the line cannot make one. */
export function momentSpan(
  startMs: number,
  endMs: number,
  index: number,
  count: number,
): { startMs: number; endMs: number } | null {
  const length = endMs - startMs;
  if (!Number.isFinite(length) || startMs < 0 || length <= 0 || length > MAX_LINE_MS) return null;
  if (length > MAX_MOMENT_MS) {
    const middle = startMs + (length * (index + 0.5)) / Math.max(1, count);
    const from = Math.min(Math.max(startMs, middle - MAX_MOMENT_MS / 2), endMs - MAX_MOMENT_MS);
    return { startMs: Math.round(from), endMs: Math.round(from + MAX_MOMENT_MS) };
  }
  const short = Math.max(0, MIN_MOMENT_MS - length);
  const from = Math.max(0, startMs - short / 2);
  return { startMs: Math.round(from), endMs: Math.round(Math.max(endMs, from + length + short)) };
}

const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];
const DIFFICULTY_LEVEL: Record<string, number> = { beginner: 0.5, intermediate: 2.5, advanced: 4, expert: 5 };

/** A level as a number, or null when it is not one. */
function levelOf(cefr: string | null | undefined, difficulty?: string | null): number | null {
  const i = CEFR.indexOf(cefr?.trim().toUpperCase() ?? "");
  if (i >= 0) return i;
  return DIFFICULTY_LEVEL[difficulty?.trim().toLowerCase() ?? ""] ?? null;
}

interface Occurrence {
  moment: ClipMoment;
  /** This line's word-for-word meaning, when it has one. */
  gloss: string | null;
  /** The same Arabic word is in the line's natural translation, and the line is short. */
  confirmed: boolean;
  /** The gloss, or one that can be found in the line's Arabic, by key. */
  arabicKeys: Set<string>;
}

interface Entry {
  word: string;
  occurrences: Occurrence[];
  /** Meanings a clip's own word list gives, by video. */
  listed: Map<string, string>;
  level: number | null;
  /** Written small somewhere, so it is a word; or only ever a capital inside a line, so it is a name. */
  small: boolean;
  name: boolean;
}

/** A clip's word list, as single English words with an Arabic meaning. */
function listedWords(vocabulary: unknown): Array<{ english: string; arabic: string }> {
  if (!Array.isArray(vocabulary)) return [];
  return vocabulary.flatMap((item) => {
    const row = item as { english?: unknown; arabic?: unknown } | null;
    const english = typeof row?.english === "string" ? row.english.trim() : "";
    const arabic = typeof row?.arabic === "string" ? row.arabic.trim() : "";
    return /^[A-Za-z]{3,}$/.test(english) && /[\u0621-\u064A]/.test(arabic) ? [{ english: english.toLowerCase(), arabic }] : [];
  });
}

/** The meaning to teach, or null when none is trustworthy. */
function chooseMeaning(entry: Entry): { meaning: string; fits: (o: Occurrence) => boolean } | null {
  for (const o of entry.occurrences) {
    const meaning = entry.listed.get(o.moment.videoId);
    if (!meaning) continue;
    const key = arabicKey(meaning);
    return { meaning, fits: (x) => entry.listed.has(x.moment.videoId) || x.arabicKeys.has(key) };
  }

  const votes = new Map<string, { spelling: string; count: number; confirmed: boolean }>();
  let cast = 0;
  for (const o of entry.occurrences) {
    if (!o.gloss) continue;
    const key = arabicKey(o.gloss);
    if (key.length < 2) continue;
    cast += 1;
    const vote = votes.get(key) ?? { spelling: o.gloss, count: 0, confirmed: false };
    vote.count += 1;
    vote.confirmed ||= o.confirmed;
    votes.set(key, vote);
  }
  const [best] = [...votes.entries()].sort(([, a], [, b]) => b.count - a.count);
  if (!best) return null;
  const [key, vote] = best;
  // Lines that disagree are telling us the word means several things, or that
  // the lines did not line up. Either way there is no one meaning to teach.
  if (vote.count * 2 <= cast) return null;
  if (vote.count < 2 && !vote.confirmed) return null;
  return { meaning: vote.spelling.replace(DIACRITICS, ""), fits: (x) => x.arabicKeys.has(key) };
}

/**
 * The words worth teaching, best first: near the learner's level, then heard
 * in the most clips, then heard the most.
 */
export function pickClipWords(
  videos: ReadonlyArray<ClipVideo>,
  { savedWords = [], level = null }: { savedWords?: Iterable<string>; level?: string | null } = {},
): ClipWord[] {
  const known = new Set<string>();
  for (const saved of savedWords) {
    const words = englishWords(saved);
    if (words.length === 1) for (const form of baseForms(words[0])) known.add(form);
  }

  const entries = new Map<string, Entry>();
  // Every form a word already filed may be met in, so "story" finds "stories".
  const filedUnder = new Map<string, Entry>();

  for (const video of videos) {
    const videoLevel = levelOf(video.cefr_level, video.difficulty);
    const listed = listedWords(video.vocabulary);
    const { spoken } = splitTranscriptLines(
      Array.isArray(video.transcript_lines) ? (video.transcript_lines as TranscriptLine[]) : [],
    );
    for (const line of spoken) {
      const english = line?.english?.trim();
      if (!english || typeof line.startMs !== "number" || typeof line.endMs !== "number") continue;
      const words = englishWords(english);
      const aligned = alignLiteral(english, line.literal);
      const natural = new Set([line.arabic, line.fusha].flatMap((t) => arabicWords(t ?? "").map(arabicKey)));
      const seen = new Set<string>();
      words.forEach((surface, i) => {
        const word = surface.toLowerCase();
        if (!/^[a-z]{3,}$/.test(word) || COMMON_ENGLISH.has(word) || seen.has(word)) return;
        const span = momentSpan(line.startMs!, line.endMs!, i, words.length);
        if (!span) return;
        seen.add(word);
        const forms = baseForms(word);
        let entry = forms.map((form) => filedUnder.get(form)).find((e) => e);
        if (!entry) {
          entry = { word, occurrences: [], listed: new Map(), level: null, small: false, name: false };
          entries.set(word, entry);
        }
        for (const form of forms) if (!filedUnder.has(form)) filedUnder.set(form, entry);
        if (word.length < entry.word.length) entry.word = word;
        if (surface[0] === word[0]) entry.small = true;
        else if (i > 0) entry.name = true;

        const gloss = aligned.get(i) ?? null;
        const confirmed = !!gloss && words.length <= 7 && natural.has(arabicKey(gloss));
        entry.occurrences.push({
          moment: { videoId: video.id, english, arabic: line.arabic?.trim() ?? "", surface, ...span },
          gloss,
          confirmed,
          arabicKeys: gloss ? new Set([...natural, arabicKey(gloss)]) : natural,
        });
        const own = listed.find((item) => sameWord(item.english, word));
        if (own) entry.listed.set(video.id, own.arabic);
        if (videoLevel !== null) entry.level = entry.level === null ? videoLevel : Math.min(entry.level, videoLevel);
      });
    }
  }

  const target = levelOf(level);
  const ranked: Array<{ word: ClipWord; far: number; videos: number; times: number }> = [];
  for (const entry of entries.values()) {
    if (baseForms(entry.word).some((form) => known.has(form))) continue;
    if (entry.name && !entry.small) continue;
    const chosen = chooseMeaning(entry);
    if (!chosen) continue;

    const moments: ClipMoment[] = [];
    for (const o of entry.occurrences) {
      if (moments.length === MAX_MOMENTS) break;
      if (!chosen.fits(o) || moments.some((m) => m.videoId === o.moment.videoId)) continue;
      moments.push(o.moment);
    }
    if (moments.length === 0) continue;
    ranked.push({
      word: { word: entry.word, meaning: chosen.meaning, moments },
      // A word from a clip more than a level away waits behind the rest.
      far: target === null || entry.level === null ? 0 : Math.max(0, Math.abs(entry.level - target) - 1),
      videos: new Set(entry.occurrences.map((o) => o.moment.videoId)).size,
      times: entry.occurrences.length,
    });
  }
  ranked.sort(
    (a, b) => a.far - b.far || b.videos - a.videos || b.times - a.times || a.word.word.localeCompare(b.word.word),
  );
  return ranked.map((r) => r.word);
}

/** Three meanings to choose from, the right one among them, in an order fixed by `turn`. */
export function meaningOptions(words: ReadonlyArray<ClipWord>, index: number, turn = index): string[] {
  const right = words[index].meaning;
  const used = new Set([arabicKey(right)]);
  const others: string[] = [];
  for (let step = 1; step < words.length && others.length < 2; step++) {
    const other = words[(index + step) % words.length].meaning;
    const key = arabicKey(other);
    if (used.has(key)) continue;
    used.add(key);
    others.push(other);
  }
  const at = (turn * 7 + right.length) % (others.length + 1);
  return [...others.slice(0, at), right, ...others.slice(at)];
}

/** A line cut round the word being taught, for highlighting. */
export function splitAtWord(english: string, surface: string): [string, string, string] {
  const match = new RegExp(`\\b${surface}\\b`).exec(english);
  if (!match) return [english, "", ""];
  return [english.slice(0, match.index), match[0], english.slice(match.index + match[0].length)];
}
