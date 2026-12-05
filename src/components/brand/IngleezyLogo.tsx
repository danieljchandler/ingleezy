import { cn } from "@/lib/utils";
import { ALEF_MARK as M } from "./alefMark";

/**
 * The wordmark: "إngleezy" in Inter Tight 800, with "eezy" on a tilted red
 * caption-highlight block (brand "Caption · Rec", 2026-12-03).
 *
 * The "i" is an Arabic alef with hamza below (إ), drawn from Inter Tight's own
 * "l" so its stem matches the letters beside it (see alefMark.ts). The
 * highlight is the product in one gesture: a real English line with one word
 * lit up, the way the app's captions mark the word to stop on.
 *
 * Live text plus one inline SVG, so it scales, themes and stays crisp. The
 * visible letters are hidden from assistive tech and the lockup is announced
 * as "Ingleezy". Text on the red is always the dark ink (accent-foreground):
 * white on this red fails contrast.
 */
export function IngleezyLogo({
  className,
  iconOnly = false,
  plain = false,
}: {
  className?: string;
  /** The app-icon tile instead of the wordmark — headers and tight spots. */
  iconOnly?: boolean;
  /** No highlight block, for places where a red block would compete. */
  plain?: boolean;
}) {
  if (iconOnly) {
    return (
      <img
        src="/brand/ingleezy-icon.svg"
        alt="Ingleezy"
        className={cn("h-[1.6em] w-auto select-none", className)}
        draggable={false}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label="Ingleezy"
      dir="ltr"
      className={cn("inline-block select-none whitespace-nowrap font-wordmark text-foreground", className)}
    >
      <span aria-hidden>
        <AlefGlyph />
        ngl
        {plain ? (
          "eezy"
        ) : (
          <span className="ms-[0.05em] inline-block -rotate-2 rounded-[0.16em] bg-accent px-[0.1em] pb-[0.06em] leading-[1.05] text-accent-foreground">
            eezy
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * The alef mark sized as one letter of the surrounding text: one Inter Tight
 * advance wide, sitting on the baseline, the hamza hanging below it like a
 * descender. Takes the text colour.
 */
export function AlefGlyph({ className }: { className?: string }) {
  const height = M.ascender + M.hamzaBottom;
  return (
    <svg
      aria-hidden
      viewBox={`0 ${-M.ascender} ${M.advance} ${height}`}
      className={cn("inline-block overflow-visible", className)}
      style={{
        width: `${M.advance / M.unitsPerEm}em`,
        height: `${height / M.unitsPerEm}em`,
        verticalAlign: `${-M.hamzaBottom / M.unitsPerEm}em`,
      }}
    >
      <path d={M.alef} fill="currentColor" />
      <path d={M.hamza} fill="currentColor" stroke="currentColor" strokeWidth={M.hamzaStroke} strokeLinejoin="round" />
    </svg>
  );
}
