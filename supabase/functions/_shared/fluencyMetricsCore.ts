/**
 * What a recording says about fluency, from the words and when each was said.
 *
 * Adapted from Hikaya's fluencyMetricsCore for English: words per minute
 * instead of estimated syllables, and English fillers. Raw figures only, no
 * score and no bands: a learner is compared with their own last take.
 *
 * Pure, so the Vitest suite and the page's types can import it. Times are in
 * seconds from the start of the recording.
 */
import { englishWords } from "./englishMatch.ts";

export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/**
 * A silence between two words counts as a pause from here. Shorter gaps are
 * ordinary articulation and breath, and recognisers place word ends loosely.
 */
export const PAUSE_MIN_SEC = 0.5;
/** From here a pause is one a listener notices. */
export const LONG_PAUSE_SEC = 1.5;

export interface FluencyMetrics {
  durationSec: number;
  /** Words said, fillers left out. */
  wordCount: number;
  /** Over the whole recording. Null when nothing can be rated. */
  wordsPerMinute: number | null;
  fillerCount: number;
  /** A word said twice in a row ("I I went"). Shown, never scored. */
  repetitionCount: number;
  /** The four below need the time of each word; null when the recogniser gave none. */
  pauseCount: number | null;
  longPauseCount: number | null;
  pausesPerMinute: number | null;
  /** Average words said between two pauses. */
  meanRunWords: number | null;
}

const FILLERS = new Set(["um", "umm", "uh", "uhh", "uhm", "er", "erm", "hmm", "mm", "mhm", "ah"]);

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * `words` is null when only the text is known: the rate still holds, because
 * the length of the recording is measured by the app, and pauses are left out
 * rather than guessed.
 */
export function computeFluencyMetrics(
  text: string,
  words: readonly TimedWord[] | null,
  recordedSec: number,
): FluencyMetrics {
  const timed = (words ?? [])
    .filter((w) => w.text.trim() && Number.isFinite(w.start) && Number.isFinite(w.end))
    .map((w) => ({ ...w, end: Math.max(w.start, w.end) }))
    .sort((a, b) => a.start - b.start);
  const all = timed.length > 0 ? timed.flatMap((w) => englishWords(w.text)) : englishWords(text);
  const spoken = all.filter((w) => !FILLERS.has(w));
  const lastEnd = timed.length > 0 ? Math.max(...timed.map((w) => w.end)) : 0;
  const durationSec = Math.max(Number.isFinite(recordedSec) ? recordedSec : 0, lastEnd, 0);
  const perMinute = (n: number) => (durationSec > 0 ? round1((n / durationSec) * 60) : null);

  let repetitionCount = 0;
  for (let i = 1; i < spoken.length; i++) if (spoken[i] === spoken[i - 1]) repetitionCount += 1;

  const base = {
    durationSec: round1(durationSec),
    wordCount: spoken.length,
    wordsPerMinute: spoken.length > 0 ? perMinute(spoken.length) : null,
    fillerCount: all.length - spoken.length,
    repetitionCount,
  };
  if (timed.length === 0) {
    return { ...base, pauseCount: null, longPauseCount: null, pausesPerMinute: null, meanRunWords: null };
  }

  const gaps: number[] = [];
  let reached = timed[0].end;
  for (const word of timed.slice(1)) {
    const gap = word.start - reached;
    if (gap >= PAUSE_MIN_SEC) gaps.push(gap);
    reached = Math.max(reached, word.end);
  }
  return {
    ...base,
    pauseCount: gaps.length,
    longPauseCount: gaps.filter((g) => g >= LONG_PAUSE_SEC).length,
    pausesPerMinute: perMinute(gaps.length),
    meanRunWords: round1(spoken.length / (gaps.length + 1)),
  };
}
