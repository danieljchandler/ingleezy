import { cn } from "@/lib/utils";
import { Rating, estimateNextInterval, type ScheduleOptions } from "@/lib/spacedRepetition";
import { useReviewScheduleOptions } from "@/hooks/useReviewScheduleOptions";

interface RatingButtonsProps {
  onRate: (rating: Rating) => void;
  stability: number;
  difficulty: number;
  intervalDays: number;
  repetitions: number;
  /** Real days since last review, so the previewed intervals match scheduling. */
  elapsedDays?: number;
  disabled?: boolean;
  /** Explicit FSRS schedule options (without fuzz); defaults to the learner's calibrated profile options. */
  schedule?: ScheduleOptions;
  /** Called when clicked while disabled (e.g. to focus an unrevealed card). */
  onBlocked?: () => void;
}

/**
 * The four spaced-repetition ratings as one bar, each with the interval it
 * would schedule, so the choice is about when to see the card again rather than
 * about grading oneself.
 */
export const RatingButtons = ({
  onRate,
  stability,
  difficulty,
  intervalDays,
  repetitions,
  elapsedDays,
  disabled,
  schedule,
  onBlocked,
}: RatingButtonsProps) => {
  const scheduleFor = useReviewScheduleOptions();
  const baseOptions = schedule ?? scheduleFor("preview");
  const previewOptions: ScheduleOptions = {
    desiredRetention: baseOptions.desiredRetention,
    stabilityMultiplier: baseOptions.stabilityMultiplier,
    weights: baseOptions.weights,
  };
  // "Good" is the filled one: it is the answer to most cards, and the one a
  // learner should not have to look for. "Again" is the amber of a miss.
  const buttons: { rating: Rating; label: string; tone: string }[] = [
    { rating: "again", label: "من جديد", tone: "bg-card text-destructive hover:bg-muted" },
    { rating: "hard", label: "صعب", tone: "bg-card text-foreground hover:bg-muted" },
    { rating: "good", label: "جيد", tone: "bg-primary text-primary-foreground hover:bg-primary/90" },
    { rating: "easy", label: "سهل", tone: "bg-card text-foreground hover:bg-muted" },
  ];

  return (
    <div
      role="group"
      aria-label="ما مدى تذكّرك لها؟"
      className="grid w-full grid-cols-4 divide-x divide-border overflow-hidden rounded-[22px] border border-border rtl:divide-x-reverse"
    >
      {buttons.map(({ rating, label, tone }) => {
        const nextInterval = estimateNextInterval(
          rating,
          stability,
          difficulty,
          intervalDays,
          repetitions,
          elapsedDays,
          previewOptions,
        );

        return (
          <button
            key={rating}
            type="button"
            onClick={() => {
              if (disabled) {
                onBlocked?.();
                return;
              }
              onRate(rating);
            }}
            disabled={disabled && !onBlocked}
            aria-disabled={disabled || undefined}
            className={cn(
              "flex min-h-16 flex-col items-center justify-center gap-0.5 px-1 transition-colors",
              // Inset, because the bar clips anything drawn outside a key.
              "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-current",
              tone,
              disabled && "cursor-not-allowed opacity-50",
            )}
          >
            <span className="text-[15px] font-semibold leading-6">{label}</span>
            <span className="text-xs leading-4 tabular-nums">{nextInterval}</span>
          </button>
        );
      })}
    </div>
  );
};
