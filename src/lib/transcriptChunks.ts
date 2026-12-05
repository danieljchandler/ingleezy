/**
 * transcriptChunks — capturing multi-word chunks out of a clip's transcript.
 *
 * Ported from Hikaya, where the same idea mines compounds that native
 * reviewers marked (`WordToken.compoundRef`, or the legacy `(→ first-word)`
 * gloss) into chunk-deck candidates. Here the clip is English, so the learner
 * does the marking: on the line being heard they pick a run of words ("on
 * the other hand", "I'm about to") and save it as one phrase, because a
 * chunk is learned and recalled whole, not word by word.
 *
 * Pure — no network, no DOM.
 */

import type { WordToken } from "@/types/transcript";

/** Longest run a learner can save as one phrase: past this it is a sentence. */
export const MAX_CHUNK_WORDS = 8;

/** Strip leading and trailing punctuation, keeping inner apostrophes and hyphens. */
export function cleanWord(surface: string): string {
  return surface.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "").replace(/^'+|'+$/g, "");
}

/** The words of a line, in order, as the learner sees them (punctuation kept). */
export function lineWords(text: string | null | undefined): string[] {
  return (text ?? "").split(/\s+/).filter((w) => cleanWord(w).length > 0);
}

/**
 * The phrase between two picked words, inclusive, in either order.
 * Outer punctuation is trimmed; inner punctuation ("well, actually") stays.
 * Returns null for an out-of-range pick or a run longer than MAX_CHUNK_WORDS.
 */
export function chunkText(words: string[], a: number, b: number): string | null {
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  if (start < 0 || end >= words.length) return null;
  if (end - start + 1 > MAX_CHUNK_WORDS) return null;
  const run = words.slice(start, end + 1);
  run[0] = run[0].replace(/^[^\p{L}\p{N}']+/u, "");
  run[run.length - 1] = run[run.length - 1].replace(/[^\p{L}\p{N}']+$/u, "");
  const phrase = run.join(" ").trim();
  return phrase.length > 0 ? phrase : null;
}

/** A token marked as the continuation of the compound started before it. */
function isContinuation(token: WordToken): boolean {
  return !!token.compoundRef || !!token.gloss?.startsWith("(→");
}

/**
 * The compounds a reviewer marked in a line's tokens: each a maximal run of
 * one unmarked token followed by continuation tokens, with the whole-phrase
 * gloss the first token carries (Hikaya's convention, unchanged).
 */
export function compoundRuns(tokens: WordToken[] | null | undefined): Array<{ text: string; gloss: string | null }> {
  const list = tokens ?? [];
  const runs: Array<{ text: string; gloss: string | null }> = [];
  let i = 0;
  while (i < list.length) {
    if (isContinuation(list[i]) || i + 1 >= list.length || !isContinuation(list[i + 1])) {
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < list.length && isContinuation(list[end])) end += 1;
    const run = list.slice(i, end);
    const text = run.map((t) => t.surface).join(" ").trim();
    const gloss = run[0]?.gloss?.trim() || null;
    if (text) runs.push({ text, gloss: gloss && !gloss.startsWith("(→") ? gloss : null });
    i = end;
  }
  return runs;
}

/** Entries whose text is several words: a chunk being filed as a word. */
export function multiWordEntries<T extends { english: string }>(entries: T[]): T[] {
  return entries.filter((e) => (e.english ?? "").trim().split(/\s+/).length > 1);
}
