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
 * The four spaced-repetition ratings, each with the interval it would
 * schedule, so the choice is about when to see the card again rather than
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
  // Four pills under the thumb. "Good" is the filled one: it is the answer
  // to most cards, and the one a learner should not have to look for.
  const buttons: { rating: Rating; label: string; color: string }[] = [
    { rating: "again", label: "من جديد", color: "bg-tint-clay text-clay-ink hover:bg-tint-clay/70" },
    { rating: "hard", label: "صعب", color: "bg-tint-gold text-accent-ink hover:bg-tint-gold/70" },
    { rating: "good", label: "جيد", color: "bg-primary text-primary-foreground hover:bg-primary/90" },
    { rating: "easy", label: "سهل", color: "bg-tint-sage text-success-ink hover:bg-tint-sage/70" },
  ];

  return (
    <div className="mx-auto w-full max-w-md">
      <p className="mb-2.5 text-center text-sm text-muted-foreground">ما مدى تذكّرك لها؟</p>
      <div className="grid grid-cols-4 gap-2">
        {buttons.map(({ rating, label, color }) => {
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
                "flex h-16 flex-col items-center justify-center gap-0.5 rounded-full px-1",
                color,
                "transition-[transform,background-color] duration-150 active:scale-[0.97]",
                disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <span className="text-[15px] font-semibold leading-5">{label}</span>
              <span className="text-xs leading-4 opacity-80">{nextInterval}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
