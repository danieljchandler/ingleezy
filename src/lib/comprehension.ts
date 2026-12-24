/**
 * Transcript-level comprehension: what fraction of a video's actual words does
 * this learner already know?
 *
 * The research consensus behind comprehensible input is that learners progress
 * fastest on material where they know the large majority of the words. The
 * app is unusually well placed to compute that — it owns the transcripts and
 * knows the learner's vocabulary from real SRS state — but until now nothing
 * did: the feed's comprehension score samples only a video's 5–15 curated
 * highlight words, and the browse tab had no signal at all.
 *
 * Everything here is pure and runs client-side: transcripts arrive with the
 * Discover feed and the learner's decks are already in the react-query cache,
 * so coverage costs no network at all. (The server-side rule — never trust a
 * client-supplied "words I know" list — is about prompts to generators; this
 * is display, computed from the same rows the server would read.)
 *
 * What is measured is the English that is spoken, against the English side of
 * the learner's cards. The Arabic beside it is their own language, which they
 * already read. Words compare by their light stem (runs/running), and the
 * everyday words every learner has met (the, you, is) count as known, because
 * without them every beginner would see 5% on everything.
 */
import { stemEnglish } from "../../supabase/functions/_shared/englishMatch";
import { COMMON_ENGLISH, englishWords } from "@/lib/wordClips";

export type ComprehensionBand = "comfortable" | "stretch" | "challenge";

export interface Comprehension {
  /** 0..1 — fraction of transcript tokens the learner knows. */
  coverage: number;
  band: ComprehensionBand;
  totalTokens: number;
  unknownTokens: number;
}

/** Below this many countable tokens, a percentage is noise, not signal. */
export const MIN_TOKENS = 20;

/** A learner with fewer saved words than this has no meaningful "known" set. */
export const MIN_KNOWN_WORDS = 10;

const CONTRACTED: Record<string, string> = { "won't": "will", "can't": "can", "shan't": "shall" };

/** The word under a contraction or a possessive: "they're" is they, "don't" is do. */
const uncontracted = (word: string): string =>
  CONTRACTED[word] ?? word.replace(/n't$/, "").replace(/'(?:s|m|d|re|ve|ll)$/, "").replace(/'$/, "");

/** The English words of a run of text, lowercase and out of their contractions. Digits are not words. */
export function tokenizeEnglish(text: string): string[] {
  return englishWords(text)
    .map((word) => uncontracted(word.toLowerCase()))
    .filter((word) => /[a-z]/.test(word));
}

const isCommon = (token: string): boolean => token.length === 1 || COMMON_ENGLISH.has(token);

/**
 * The learner's known words, as stems, from the English of their saved words
 * and phrases. A multi-word entry contributes every word that carries meaning:
 * saving a phrase means having met each of them.
 */
export function buildKnownTokenSet(entries: Array<string | null | undefined>): Set<string> {
  const known = new Set<string>();
  for (const entry of entries) {
    if (!entry) continue;
    for (const token of tokenizeEnglish(entry)) if (!isCommon(token)) known.add(stemEnglish(token));
  }
  return known;
}

/**
 * Coverage of a video's spoken English against a known-word set. Returns null
 * when there is not enough English to measure (a clip spoken in Arabic, a
 * short one): a card without a figure beats one built on noise.
 */
export function transcriptComprehension(lines: unknown, known: Set<string>): Comprehension | null {
  if (!Array.isArray(lines)) return null;

  let total = 0;
  let unknown = 0;
  for (const raw of lines) {
    const english = (raw as { english?: unknown } | null)?.english;
    if (typeof english !== "string") continue;
    for (const token of tokenizeEnglish(english)) {
      total++;
      if (!isCommon(token) && !known.has(stemEnglish(token))) unknown++;
    }
  }
  if (total < MIN_TOKENS) return null;

  const coverage = (total - unknown) / total;
  return { coverage, band: comprehensionBand(coverage), totalTokens: total, unknownTokens: unknown };
}

/**
 * The i+1 bands: ≥90% known reads comfortably, 70–90% is the productive
 * stretch zone where new words have enough context to stick, under 70% is a
 * wall.
 */
export function comprehensionBand(coverage: number): ComprehensionBand {
  if (coverage >= 0.9) return "comfortable";
  if (coverage >= 0.7) return "stretch";
  return "challenge";
}

/** Tailwind classes for the coverage bar, one tone per band. */
export function comprehensionBarClass(band: ComprehensionBand): string {
  switch (band) {
    case "comfortable":
      return "bg-emerald-500";
    case "stretch":
      return "bg-amber-500";
    case "challenge":
      return "bg-rose-500";
  }
}

/** Short label for the badge and the filter chip. */
export function comprehensionLabel(band: ComprehensionBand): string {
  switch (band) {
    case "comfortable":
      return "مريح";
    case "stretch":
      return "مناسب تماماً";
    case "challenge":
      return "صعب";
  }
}
