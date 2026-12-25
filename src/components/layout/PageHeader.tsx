import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { InfoHint } from "@/components/InfoHint";
import { WordArt } from "@/components/caption/WordArt";

interface PageHeaderProps {
  /** The screen's name. One line, no punctuation. */
  title: ReactNode;
  /** Set the title on the red highlight, the brand's gesture. Short titles, on pages with no red block near the top. */
  highlight?: boolean;
  /** What the screen is for, in the learner's words. */
  subtitle?: ReactNode;
  /** The page's name in English, drawn big above the title: the page's picture. */
  word?: string;
  /** The Arabic word drawn in English mode, when the title is not its translation. */
  wordArabic?: string;
  /** Small line over the header: the part of the app this belongs to. */
  section?: ReactNode;
  /** The other end of that line: dialect, level, "3 of 14". */
  meta?: ReactNode;
  /** The (i) explanation beside the title. */
  hint?: { title: string; body: string; cta?: string };
  /** Sits before the title: an icon, or an InfoHint. */
  icon?: ReactNode;
  /** Trailing slot: a count, a filter, one action. Not a toolbar. */
  action?: ReactNode;
  className?: string;
}

/**
 * The one page header.
 *
 * A thin rule with a corner label, the page's English name drawn big, then the
 * title. Every learner page opens on it, so moving between screens never feels
 * like changing apps.
 *
 * The h1 holds the title and nothing else. The hint and the drawn word sit
 * outside it, so a page keeps the accessible name it is found by.
 */
export function PageHeader({
  title,
  highlight,
  subtitle,
  word,
  wordArabic,
  section,
  meta,
  hint,
  icon,
  action,
  className,
}: PageHeaderProps) {
  const topLine = section || meta;
  return (
    <header className={cn("mb-6 pt-1", className)}>
      {topLine && (
        <div className="flex justify-between gap-3 border-t border-foreground/70 pt-2 text-xs leading-5 text-muted-foreground">
          <span>{section}</span>
          {meta && <span className="text-end">{meta}</span>}
        </div>
      )}
      {word && (
        <div className="mt-1 [container-type:inline-size]">
          <WordArt word={word} arabic={wordArabic ?? (typeof title === "string" ? title : undefined)} max={4} className="text-end" />
        </div>
      )}
      <div className={cn("flex items-end justify-between gap-3", (topLine || word) && "mt-1")}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {icon}
            <h1 className="font-heading text-[28px] font-semibold leading-[42px] text-foreground md:text-headline">
              {highlight ? <span className="rounded-lg bg-accent px-2 text-accent-foreground">{title}</span> : title}
            </h1>
            {hint && <InfoHint {...hint} size="md" />}
          </div>
          {subtitle && <p className="mt-1 text-body-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
        </div>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
    </header>
  );
}
