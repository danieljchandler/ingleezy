/** A learner reading in a second language, not a native skimming. */
const WORDS_PER_MINUTE = 110;

/** Whole minutes to read `text`, at least one; null when there is nothing to count. */
export function readingMinutes(text: string | null | undefined): number | null {
  const words = (text ?? "").split(/\s+/).filter(Boolean).length;
  return words === 0 ? null : Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}
