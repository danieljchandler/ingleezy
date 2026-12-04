/**
 * englishMatch — comparing English words and phrases the way a learner means
 * them, for the debrief and the recap.
 *
 * Ingleezy's replacement for Hikaya's `arabicMatch.ts`. The studied text here
 * is English, so the differences to throw away are case, punctuation, curly
 * versus straight apostrophes, and light inflection: a learner who saved
 * "tired" from the line "I'm so tired" and looked up "rests" in "she rests"
 * has met the same words the transcript holds, and a quiz or a line lookup
 * must not miss them over an -s or an -ed.
 *
 * Deliberately small. The stemmer strips the regular endings (-s, -es, -ies,
 * -ed, -ied, -ing, undoing a doubled consonant or restoring a silent e) and nothing
 * else; irregular forms (went/go, made/make) stay distinct, which is the safe
 * direction for a quiz — a wrong "same word" would mark a right answer wrong.
 *
 * Pure: no I/O, no Deno APIs, so the browser can import it through the cores.
 */

/** Lowercase, straight apostrophes, punctuation dropped (keeping in-word ' and -), spaces collapsed. */
export function normalizeEnglish(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    // Anything that is not a letter, digit, apostrophe, hyphen or space goes.
    .replace(/[^\p{L}\p{N}'\-\s]/gu, " ")
    // An apostrophe or hyphen not between two word characters is punctuation.
    .replace(/(^|[^\p{L}\p{N}])['-]+|['-]+(?=[^\p{L}\p{N}]|$)/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const VOWEL = /[aeiouy]/;
/** Doubled consonants that a base form keeps (call, miss, buzz, stuff), so never undoubled. */
const KEEP_DOUBLE = new Set(["l", "s", "z", "f"]);

/**
 * The base form under an -ing or -ed: a doubled consonant undone (stopp ->
 * stop), else a silent e put back on a short consonant-vowel-consonant stem
 * (mak -> make, hop -> hope, tir -> tire). Longer stems (visit, open) and
 * vowel pairs (eat, rain) keep no e.
 */
function baseOf(stem: string): string {
  const undone = undouble(stem);
  if (undone !== stem) return undone;
  const vowelGroups = stem.match(/[aeiouy]+/g)?.length ?? 0;
  if (vowelGroups === 1 && /[^aeiou][aeiou][^aeiouwxy]$/.test(stem)) return `${stem}e`;
  return stem;
}

function undouble(stem: string): string {
  const last = stem[stem.length - 1];
  if (stem.length >= 4 && last === stem[stem.length - 2] && !VOWEL.test(last) && !KEEP_DOUBLE.has(last)) {
    return stem.slice(0, -1);
  }
  return stem;
}

/**
 * The light stem of one already-normalised word: the regular inflectional
 * endings removed. Only meant for comparing two words with each other.
 */
export function stemEnglish(word: string): string {
  let w = normalizeEnglish(word).replace(/'s$|s'$/, "");
  if (!w || w.includes(" ")) return w;
  if (w.length > 4 && w.endsWith("ies")) {
    w = `${w.slice(0, -3)}y`;
  } else if (w.length > 4 && w.endsWith("ied")) {
    w = `${w.slice(0, -3)}y`;
  } else if (w.length > 5 && w.endsWith("ing") && VOWEL.test(w.slice(0, -3))) {
    w = baseOf(w.slice(0, -3));
  } else if (w.length > 4 && w.endsWith("ed") && VOWEL.test(w.slice(0, -2))) {
    w = baseOf(w.slice(0, -2));
  } else if (w.length > 4 && /(?:sh|ch|x|ss|zz)es$/.test(w)) {
    w = w.slice(0, -2);
  } else if (w.length > 3 && w.endsWith("s") && !/(?:ss|us|is)$/.test(w)) {
    w = w.slice(0, -1);
  }
  return w;
}

/** The same word, allowing for case, punctuation and regular inflection. */
export function sameEnglishWord(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeEnglish(a);
  const nb = normalizeEnglish(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return stemEnglish(na) === stemEnglish(nb);
}

/** Normalised words of a phrase or line. */
export function englishWords(s: string | null | undefined): string[] {
  const n = normalizeEnglish(s);
  return n ? n.split(" ") : [];
}

/**
 * Whether `phrase` occurs in `text` as a run of whole words, each matched with
 * `sameEnglishWord`. "rest" is in "Go and rest, man" and in "she rests"; it is
 * not in "interest".
 */
export function containsEnglishPhrase(text: string | null | undefined, phrase: string | null | undefined): boolean {
  const needle = englishWords(phrase);
  if (needle.length === 0) return false;
  const hay = englishWords(text);
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((word, j) => sameEnglishWord(hay[i + j], word))) return true;
  }
  return false;
}
