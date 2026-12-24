import { Link } from "react-router-dom";
import { WordRow } from "@/components/caption";
import { ChevronOpen } from "@/components/shared/DirectionalIcon";
import { GoalBar } from "@/components/today/DailyGoal";
import { DueBand } from "@/components/today/DueBand";
import { useDailyGoal } from "@/hooks/useDailyGoal";
import { useTodayQueue } from "@/hooks/useTodayQueue";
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
  const tasks = useTodayQueue();
  const plan = buildPlan(tasks);
  const { xpToday, goal } = useDailyGoal();
  const next = [...plan.steps, ...plan.extras]
    .filter((task) => !task.done && task.id !== "flashcards")
    .slice(0, MAX_TASKS);

  return (
    <section aria-labelledby="today-strip">
      <Link to="/today" className="flex items-center gap-3 py-2 text-foreground no-underline">
        <span className="min-w-0 flex-1">
          <span id="today-strip" className="block text-lg font-semibold leading-7">{AR.today.planTitle}</span>{" "}
          <span className="block text-[13px] leading-5 tabular-nums text-muted-foreground">
            {`أنجزت ${plan.done} من ${plan.steps.length} · ${xpToday} من ${goal} نقطة`}
          </span>
          <GoalBar value={xpToday} target={goal} className="mt-2" />
        </span>
        <ChevronOpen className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
      {/* Light, not red: the skill tiles under it are the red on this page. */}
      <DueBand className="mt-2" tone="light" review={tasks.find((task) => task.id === "flashcards")} />
      {next.map((task) => (
        <WordRow
          key={task.id}
          to={task.route}
          title={task.title}
          word={TASK_WORD[task.id]}
          meta={AR.today.minutes(task.estMinutes)}
        />
      ))}
    </section>
  );
}
