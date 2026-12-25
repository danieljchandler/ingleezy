import { Check } from "lucide-react";
import { GoalBar } from "@/components/today/DailyGoal";
import { useUserXP, useWeeklyGoal } from "@/hooks/useGamification";
import { useReviewStreak } from "@/hooks/useReviewStreak";
import { AR } from "@/lib/strings";
import { xpEarnedToday } from "@/lib/todayCompletion";
import { cn } from "@/lib/utils";

/**
 * The learner's week: the run, the last seven days it is made of, and the
 * weekly goal's two figures.
 *
 * The region is named with the full phrase ("سلسلة 4 أيام"), so it reads as a
 * sentence to a screen reader and not as a bare numeral.
 */
export function TodayWeek({ className }: { className?: string }) {
  const { days, week } = useReviewStreak();
  const { data: goal } = useWeeklyGoal();
  const { data: xp } = useUserXP();

  const name = days > 0 ? AR.today.streakAlive(AR.streak.days(days)) : AR.today.streakNone;
  const figures = goal
    ? [
        // The weekly row can lag the daily counter, and a week never holds less than today.
        { label: "نقاط الأسبوع", value: Math.max(goal.earned_xp, xpEarnedToday(xp)), target: goal.target_xp },
        { label: "مراجعات الأسبوع", value: goal.completed_reviews, target: goal.target_reviews },
      ]
    : [];

  return (
    <section aria-label={name} className={cn("rounded-[28px] bg-card p-5", className)}>
      <p className="font-semibold leading-7">{name}</p>
      <ol aria-label={AR.today.lastSevenDays} className="mt-3 grid grid-cols-7 gap-1.5">
        {week.map((day) => (
          <li
            key={day.date}
            aria-label={day.done ? AR.today.dayDone : day.isToday ? AR.today.dayToday : undefined}
            className="flex flex-col items-center gap-1.5"
          >
            <span
              className={cn(
                "grid h-9 w-full max-w-11 place-items-center rounded-xl",
                day.done
                  ? "bg-primary text-primary-foreground"
                  : day.isToday
                    ? "ring-[1.5px] ring-inset ring-foreground"
                    : "bg-muted",
              )}
            >
              {day.done && <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden />}
            </span>
            <span aria-hidden className={cn("text-xs leading-5", day.isToday ? "font-semibold" : "text-muted-foreground")}>
              {day.label}
            </span>
          </li>
        ))}
      </ol>
      {figures.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-5 border-t border-border pt-4">
          {figures.map(({ label, value, target }) => (
            <div key={label} className="flex flex-col-reverse gap-1">
              <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
              <dd>
                <bdi dir="ltr" className="tabular-nums">
                  <span className="font-display text-2xl font-bold leading-8">{value}</span>
                  {target > 0 && <span className="text-[13px] text-muted-foreground">{` / ${target}`}</span>}
                </bdi>
                {target > 0 && <GoalBar value={value} target={target} className="mt-1" />}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
