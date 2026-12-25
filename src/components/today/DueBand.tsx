import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { WordArt } from "@/components/caption";
import { TONE_GROUND, TONE_SUBTITLE, type Tone } from "@/components/caption/tones";
import { useSRSStats } from "@/hooks/useSRSStats";
import type { TodayTask } from "@/hooks/useTodayQueue";
import { AR } from "@/lib/strings";
import { dueCount } from "@/lib/todayPlan";
import { cn } from "@/lib/utils";

/**
 * The cards that are due, on one line: how many, how long, and the way in.
 *
 * It draws nothing when nothing is due, but a count that failed to load says
 * so: silence there would read as "you are caught up".
 */
export function DueBand({
  review,
  tone = "red",
  className,
}: {
  /** The queue's review task. */
  review: TodayTask | undefined;
  tone?: Tone;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const { isError } = useSRSStats();
  const due = dueCount(review);
  // Every count the band adds up, failed or not: the curriculum one answers
  // a failed read with 0, so asking only for the errors would leave it at 0.
  const retry = () => {
    for (const key of ["srs-stats", "review-stats", "user-vocabulary-due", "user-phrases-due-count"]) {
      void queryClient.refetchQueries({ queryKey: [key] });
    }
  };

  if (due === 0) {
    if (!isError) return null;
    return (
      <div role="status" className={cn("flex items-center justify-between gap-3 rounded-3xl bg-card px-4 py-2 text-sm", className)}>
        <span>تعذّر تحميل مراجعاتك</span>
        <button
          type="button"
          onClick={retry}
          className="min-h-11 px-2 font-semibold underline underline-offset-4"
        >
          أعد المحاولة
        </button>
      </div>
    );
  }

  return (
    <Link
      to="/review"
      className={cn(
        "flex min-h-[84px] items-center gap-4 rounded-[28px] px-5 py-3 no-underline transition-transform active:scale-[0.99]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        TONE_GROUND[tone],
        className,
      )}
    >
      <span className="font-display text-[44px] font-bold leading-[52px] tabular-nums">{due}</span>{" "}
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold leading-7">مستحقة للمراجعة</span>{" "}
        <span className={cn("block text-[13px] leading-5", TONE_SUBTITLE[tone])}>
          {`${AR.today.minutes(review!.estMinutes)} تقريباً`}
        </span>
      </span>
      <span className="block w-20 shrink-0 [container-type:inline-size] sm:w-28">
        <WordArt word="Review" arabic="مراجعة" max={1.75} className="text-start" />
      </span>
    </Link>
  );
}
