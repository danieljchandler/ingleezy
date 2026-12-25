/**
 * English typed with the keyboard still on Arabic.
 *
 * The keys are the same, only the letters printed by them differ, so "hello"
 * comes out as "اثممخ". This turns it back, by the standard Arabic (101) layout
 * on Windows, which Mac offers as "Arabic – PC". Marking it wrong would teach
 * nothing: the learner spelled the word.
 */
const KEYS: Record<string, string> = {
  ض: "q", ص: "w", ث: "e", ق: "r", ف: "t", غ: "y", ع: "u", ه: "i", خ: "o", ح: "p",
  ش: "a", س: "s", ي: "d", ب: "f", ل: "g", ا: "h", ت: "j", ن: "k", م: "l", ط: "'",
  ئ: "z", ء: "x", ؤ: "c", ر: "v", ى: "n", ة: "m", و: ",", ز: ".", ظ: "/",
};
const ARABIC_LETTER = /[\u0621-\u064A]/;

export const hasArabicLetters = (text: string): boolean => ARABIC_LETTER.test(text);

/** The English those keys spell, or null when the text is not a slip of the keyboard. */
export function englishFromArabicKeys(text: string): string | null {
  if (!hasArabicLetters(text) || /[A-Za-z]/.test(text)) return null;
  // B prints two letters, lam and alef, exactly what G then H print. English
  // writes "gh" after "ou" and "au", and after an "i" that ends or meets a T.
  const out = text
    .replace(/\uFEFB/g, "\u0644\u0627")
    .replace(/(?<=[\u062E\u0634]\u0639)\u0644\u0627|(?<=\u0647)\u0644\u0627(?=\u0641|\s|$)/g, "gh")
    .replace(/\u0644\u0627/g, "b")
    .replace(/[\u0621-\u064A]/g, (letter) => KEYS[letter] ?? letter);
  return /[\u0600-\u06FF]/.test(out) || !/[a-z]/.test(out) ? null : out;
}
