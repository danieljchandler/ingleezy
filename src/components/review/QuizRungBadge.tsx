import { Flame } from "lucide-react";
import { QUIZ_STEP_COUNT } from "@/lib/quizLadder";
import { cn } from "@/lib/utils";

interface QuizRungBadgeProps {
  step: number;
  label: string;
  /** Consecutive correct answers; shown from two up. */
  combo?: number;
  className?: string;
}

/**
 * Displays where the current card sits on the 10-step quiz ladder plus the session combo.
 */
export const QuizRungBadge = ({ step, label, combo = 0, className }: QuizRungBadgeProps) => (
  <div className={cn("flex items-center justify-between gap-3 text-[13px] text-muted-foreground", className)}>
    <div
      className="flex items-center gap-1 max-[359px]:hidden"
      role="img"
      aria-label={`الخطوة ${step} من ${QUIZ_STEP_COUNT}: ${label}`}
    >
      {Array.from({ length: QUIZ_STEP_COUNT }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 w-1.5 rounded-full transition-colors",
            i + 1 < step && "bg-primary/40",
            i + 1 === step && "bg-primary h-2 w-2",
            i + 1 > step && "bg-muted-foreground/25",
          )}
        />
      ))}
    </div>
    <span className="truncate font-medium text-foreground">{label}</span>
    {combo >= 2 && (
      <span
        className="inline-flex items-center gap-0.5 rounded-full bg-muted px-2 py-0.5 font-semibold tabular-nums text-foreground"
        aria-label={`${combo} إجابات متتالية`}
      >
        <Flame className="h-3 w-3" />
        {combo}
      </span>
    )}
  </div>
);
