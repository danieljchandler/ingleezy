import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { isEnglishChrome, loadInterfaceLanguage, subscribeInterfaceLanguage } from "@/lib/interfaceLanguage";

/** Average glyph widths in ems at the weights used, enough to fit a word to its box. */
const LATIN_EM = 0.56;
const ARABIC_EM = 0.5;

/**
 * A word drawn as big as its box allows: the page's or the tile's picture.
 *
 * Next to an Arabic label the picture is the English word. When the chrome is
 * in English the pair turns round and the Arabic word is drawn instead,
 * because "Listen" drawn over the title "Listen" says nothing.
 *
 * It is generated content (`data-word-art`, index.css) and hidden from
 * assistive tech, so it adds no text node: screen readers, text lookups and
 * the interface translator all see only the label the caller prints beside it.
 * The parent must be a size container (`[container-type:inline-size]`).
 */
export function WordArt({
  word,
  arabic,
  max = 4,
  className,
}: {
  /** The English word. */
  word: string;
  /** Its Arabic name, drawn when the chrome is in English. The word itself, where the word is what is being taught. */
  arabic?: string;
  /** Largest size, in rem. */
  max?: number;
  className?: string;
}) {
  const language = useSyncExternalStore(subscribeInterfaceLanguage, loadInterfaceLanguage, loadInterfaceLanguage);
  const showArabic = isEnglishChrome(language) && !!arabic && arabic !== word;
  const text = showArabic ? arabic : word;
  const ems = Math.max(text.length * (showArabic ? ARABIC_EM : LATIN_EM), 1);
  return (
    <span
      aria-hidden="true"
      lang={showArabic ? "ar" : "en"}
      dir={showArabic ? "rtl" : "ltr"}
      data-word-art={text}
      className={cn(
        "pointer-events-none block select-none whitespace-nowrap",
        showArabic ? "font-arabic font-bold" : "font-english font-extrabold tracking-[-0.045em]",
        className,
      )}
      style={{ fontSize: `min(${max}rem, ${(94 / ems).toFixed(1)}cqi)`, lineHeight: showArabic ? 1.5 : 1.05 }}
    />
  );
}
