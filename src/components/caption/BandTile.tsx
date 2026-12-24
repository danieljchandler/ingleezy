import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { WordArt } from "./WordArt";
import { TONE_GROUND, TONE_SUBTITLE, type Tone } from "./tones";

export interface BandTileProps {
  title: string;
  subtitle?: ReactNode;
  /** The English word drawn big where an illustration would sit. */
  word: string;
  /** What to draw when the chrome is in English; the title unless given. */
  wordArabic?: string;
  tone?: Tone;
  /** A figure or tag at the top, beside the word: a due count, a duration. */
  badge?: ReactNode;
  to?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** Set the title as a real heading where the band stands among headed sections. */
  titleAs?: "span" | "h2" | "h3";
  /** "lead" is the tall one that opens a page; "row" is for stacks of modes. */
  size?: "lead" | "row";
  className?: string;
}

/**
 * One choice as a full-width block of colour with its English name drawn big.
 *
 * The word is the illustration, so there is no icon and no chevron. Stack two
 * or three with `toneAt(i)`, or lead a list of WordRows with one.
 */
export function BandTile({
  title,
  subtitle,
  word,
  wordArabic,
  tone = "red",
  badge,
  to,
  onClick,
  disabled,
  titleAs: Title = "span",
  size = "row",
  className,
}: BandTileProps) {
  const classes = cn(
    "relative flex w-full flex-col justify-between gap-3 overflow-hidden rounded-[28px] p-5 text-start no-underline",
    "transition-transform active:scale-[0.99]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-60",
    size === "lead" ? "min-h-[184px]" : "min-h-[136px]",
    TONE_GROUND[tone],
    className,
  );
  const body = (
    <>
      <span className="flex w-full items-start gap-3">
        {badge && <span className="shrink-0 text-sm font-semibold tabular-nums">{badge}</span>}
        <span className="block min-w-0 flex-1 [container-type:inline-size]">
          <WordArt word={word} arabic={wordArabic ?? title} max={size === "lead" ? 5 : 3.75} className="text-end" />
        </span>
      </span>
      <span className="block">
        <Title className="block font-sans text-xl font-semibold leading-8 text-inherit">{title}</Title>
        {subtitle && (
          <span className={cn("block text-[13px] leading-5", TONE_SUBTITLE[tone])}>{subtitle}</span>
        )}
      </span>
    </>
  );
  return to ? (
    <Link to={to} onClick={onClick} className={classes}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} className={classes}>
      {body}
    </button>
  );
}
