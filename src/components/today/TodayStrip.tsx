import { Link } from "react-router-dom";
import { BandTile, WordRow } from "@/components/caption";
import { ChevronOpen } from "@/components/shared/DirectionalIcon";
import { useTodayQueue } from "@/hooks/useTodayQueue";
import { useSRSStats } from "@/hooks/useSRSStats";
import { buildPlan } from "@/lib/todayPlan";
import { TASK_WORD } from "@/lib/taskWords";
import { AR } from "@/lib/strings";

/** Tasks listed under Review, which is the first of three. */
const MAX_TASKS = 2;

/**
 * The top of the Learn page: where today stands, and what is next.
 *
 * The heading opens /today. Under it Review leads when cards are due, because
 * it is the half of the app that decays if skipped; under that, the first
 * undone steps of the same plan the Today page shows.
 */
export function TodayStrip() {
  const plan = buildPlan(useTodayQueue());
  const { data: srs } = useSRSStats();
  const due = srs?.totalDueNow ?? 0;
  const next = [...plan.steps, ...plan.extras]
    .filter((task) => !task.done && task.id !== "flashcards")
    .slice(0, MAX_TASKS);

  return (
    <section aria-labelledby="today-strip">
      <Link to="/today" className="flex items-center gap-3 py-2 text-foreground no-underline">
        <span className="min-w-0 flex-1">
          <span id="today-strip" className="block text-lg font-semibold leading-7">{AR.today.planTitle}</span>
          <span className="block text-[13px] leading-5 text-muted-foreground">
            {AR.today.planProgress(plan.done, plan.steps.length)}
          </span>
        </span>
        <ChevronOpen className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
      {due > 0 && (
        <BandTile
          className="mt-1"
          to="/review"
          title="مراجعة"
          subtitle="كلماتك التي حان وقتها"
          word="Review"
          tone="light"
          badge={<span className="font-display text-4xl font-bold leading-10">{due}</span>}
        />
      )}
      {next.map((task) => (
        <WordRow
          key={task.id}
          to={task.route}
          title={task.title}
          subtitle={AR.today.minutes(task.estMinutes)}
          word={TASK_WORD[task.id]}
        />
      ))}
    </section>
  );
}
