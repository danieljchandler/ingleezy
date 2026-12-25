import { englishFromArabicKeys, hasArabicLetters } from "@/lib/arabicKeys";

/**
 * Under a box that wants English, when Arabic was typed into it.
 *
 * At a computer that is nearly always the keyboard left on Arabic, so it offers
 * the word those keys spell in English. A phone's Arabic keyboard has its keys
 * elsewhere, so there it only says which keyboard to switch to.
 */
export function ArabicKeyboardHint({ value, onFix }: { value: string; onFix: (english: string) => void }) {
  if (!hasArabicLetters(value)) return null;
  const touch = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  const english = touch ? null : englishFromArabicKeys(value);

  return (
    <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 text-[13px] leading-6 text-muted-foreground">
      <span>{english ? "لوحة المفاتيح على العربية. هل تقصد:" : "اكتب الإجابة بلوحة المفاتيح الإنجليزية."}</span>
      {english && (
        <button
          type="button"
          dir="ltr"
          lang="en"
          onClick={() => onFix(english)}
          className="min-h-11 rounded-lg font-english text-base font-semibold text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {english}
        </button>
      )}
    </p>
  );
}
