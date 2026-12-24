import { cn } from "@/lib/utils";

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Average glyph widths in ems, with room to spare so a word is never cut. */
const LATIN_EM = 0.6;
const ARABIC_EM = 0.56;

/** Long lines step down, so a phrase fills the card rather than spilling out of it. */
function ceiling(length: number): number {
  if (length <= 12) return Infinity;
  if (length <= 24) return 3.25;
  if (length <= 48) return 2.5;
  return 1.75;
}

/**
 * The word a card is about, as big as its card allows.
 *
 * Real text, unlike the caption blocks' `WordArt`: this word is what the
 * learner came to read, so a screen reader and a text search both find it. It
 * is kept out of the interface translator too, which would otherwise print the
 * answer of a card whose Arabic happens to be a word the interface uses.
 *
 * The parent must be a size container (`[container-type:inline-size]`), which
 * the card panel is.
 */
export function HeadWord({
  text,
  size = "lg",
  as: Tag = "h1",
  className,
}: {
  text: string;
  /** lg is the question, md shares the card with a picture, sm is the answer under it. */
  size?: "lg" | "md" | "sm";
  as?: "h1" | "h2" | "p";
  className?: string;
}) {
  const arabic = ARABIC.test(text);
  const longest = Math.max(1, ...text.split(/\s+/).map((word) => word.length));
  const cap = ceiling(text.length);
  const fit = `${(96 / (longest * (arabic ? ARABIC_EM : LATIN_EM))).toFixed(1)}cqi`;
  return (
    <Tag
      dir={arabic ? "rtl" : "ltr"}
      lang={arabic ? "ar" : "en"}
      data-no-translate
      className={cn(
        "max-w-full [overflow-wrap:anywhere] text-foreground",
        size === "lg" && "[--head-max:6rem] lg:[--head-max:8.5rem]",
        size === "md" && "[--head-max:3.5rem] lg:[--head-max:5rem]",
        size === "sm" && "[--head-max:2.25rem] lg:[--head-max:3rem]",
        arabic ? "font-arabic font-semibold" : "font-english font-extrabold tracking-[-0.035em]",
        className,
      )}
      style={{
        fontSize: `min(var(--head-max), ${fit}${Number.isFinite(cap) ? `, ${cap}rem` : ""})`,
        lineHeight: arabic ? 1.5 : 1.1,
      }}
    >
      {text}
    </Tag>
  );
}
