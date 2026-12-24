import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ReviewCardProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** What is being asked, at the start of the top line. */
  label: ReactNode;
  /** The other end of that line: the deck, the quiz step. */
  detail?: ReactNode;
  /** The question, in the middle of the card. */
  children: ReactNode;
  /** Shown under the question once the card is turned. */
  answer?: ReactNode;
  /** Set while the card is face down: a tap anywhere on it turns it. */
  onReveal?: () => void;
}

/**
 * The panel every review card stands on: one line saying what is asked, the
 * word in the middle, and the answer under it.
 *
 * The tap only widens the target. The real control is the reveal button in the
 * bottom bar, which the keyboard and a screen reader reach.
 */
export const ReviewCard = ({ label, detail, children, answer, onReveal, className, ...props }: ReviewCardProps) => (
  <section
    {...props}
    onClick={onReveal}
    className={cn(
      "flex flex-1 flex-col rounded-[28px] bg-card p-5 text-center text-card-foreground shadow-soft lg:p-7",
      onReveal && "cursor-pointer",
      className,
    )}
  >
    <div className="flex items-center justify-between gap-4 text-[13px] leading-5 text-muted-foreground">
      <span className="shrink-0">{label}</span>
      {detail && <span className="min-w-0 truncate text-end">{detail}</span>}
    </div>
    <div className="flex w-full flex-1 flex-col items-center justify-center gap-3 py-4 [container-type:inline-size]">
      {children}
    </div>
    {answer && (
      <div className="flex w-full flex-col items-center gap-2 border-t border-border pt-4 [container-type:inline-size] animate-in fade-in duration-200">
        {answer}
      </div>
    )}
  </section>
);

/** The card's picture. Shown with the answer, because it usually gives it away. */
export const CardPicture = ({ src, position }: { src: string; position?: string | null }) => (
  <img
    src={src}
    alt=""
    className="max-h-[24dvh] w-full rounded-2xl object-contain lg:max-h-[34dvh]"
    style={position ? { objectPosition: `${position.replace(" ", "% ")}%` } : undefined}
  />
);
