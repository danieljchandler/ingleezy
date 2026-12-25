import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { WordArt } from "./WordArt";

export interface WordRowProps {
  title: string;
  subtitle?: ReactNode;
  /** The row's English name, drawn where an icon would sit. */
  word: string;
  /** What to draw when the chrome is in English; the title unless given. */
  wordArabic?: string;
  /** End figure, e.g. "٣ دقائق" or a count. */
  meta?: ReactNode;
  done?: boolean;
  /** A small third line, e.g. where else the row is listed. */
  note?: ReactNode;
  to?: string;
  onClick?: () => void;
  disabled?: boolean;
}

/**
 * One line of a ruled list: what it is, its English name, how long it takes.
 *
 * Put several in a plain container; each draws its own rule. The English word
 * is a picture of the title beside it, so assistive tech gets the title only.
 */
export function WordRow({ title, subtitle, word, wordArabic, meta, done = false, note, to, onClick, disabled }: WordRowProps) {
  const classes = cn(
    "group flex min-h-[68px] w-full items-center gap-3 border-b border-border py-2.5 text-start text-foreground no-underline",
    "transition-colors hover:border-foreground/40",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    "disabled:pointer-events-none disabled:opacity-60",
  );
  const body = (
    <>
      <span className="min-w-0 flex-1">
        {done && <span className="sr-only">اكتملت: </span>}
        <span className={cn("block text-[15px] font-semibold leading-6", done && "text-muted-foreground")}>{title}</span>
        {subtitle && <span className="block text-[13px] leading-5 text-muted-foreground">{subtitle}</span>}
        {note && <span className="block text-xs leading-5 text-muted-foreground">{note}</span>}
      </span>
      <span className="block w-28 shrink-0 [container-type:inline-size] sm:w-36">
        <WordArt
          word={word}
          arabic={wordArabic ?? title}
          max={1.6}
          // Its own direction is the opposite of the chrome's, so its start is the row's end.
          className={cn("text-start transition-colors group-hover:text-accent-ink", done && "text-muted-foreground")}
        />
      </span>
      {(meta || done) && (
        <span className="flex w-14 shrink-0 justify-end text-xs tabular-nums text-muted-foreground">
          {done ? <Check className="h-4 w-4 text-success-ink" aria-hidden /> : meta}
        </span>
      )}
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
