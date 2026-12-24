import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { WordRow } from "@/components/caption";
import { DailyGoal } from "@/components/today/DailyGoal";
import { AR } from "@/lib/strings";
import { TASK_WORD } from "@/lib/taskWords";
import { remainingTasks, type TodayPlan } from "@/lib/todayPlan";
import type { TodayTaskId } from "@/hooks/useTodayQueue";
import { cn } from "@/lib/utils";

/** Rows shown before the rest fold away. */
const SHORT_LIST = 4;

/**
 * The day after its next step: a short ruled list, undone first.
 *
 * Opening a row is a plain navigation. Each task marks itself on its own
 * completion event, so a learner cannot clear the day by tapping through it.
 */
export function TodayQueue({ plan, shown }: { plan: TodayPlan; shown: readonly TodayTaskId[] }) {
  const [open, setOpen] = useState(false);
  const rows = remainingTasks(plan, shown);
  const visible = open ? rows : rows.slice(0, SHORT_LIST);
  const folded = rows.length - SHORT_LIST;

  if (plan.steps.length === 0) return null;

  return (
    <section aria-labelledby="today-queue">
      {plan.complete && plan.next && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-3xl bg-card p-4">
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-success-ink" aria-hidden />
          <span>
            <span className="block font-semibold leading-6">{AR.today.planDoneTitle}</span>
            <span className="block text-[13px] leading-5 text-muted-foreground">{AR.today.planDoneBody}</span>
          </span>
        </div>
      )}

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="today-queue" className="font-sans text-lg font-semibold leading-7">{AR.today.extrasTitle}</h2>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {`أنجزت ${plan.done} من ${plan.steps.length} في خطة اليوم`}
          </p>
        </div>
        <DailyGoal />
      </div>

      <div id="today-rows" className="mt-1">
        {visible.map((task) => (
          <WordRow
            key={task.id}
            to={task.route}
            title={task.title}
            word={TASK_WORD[task.id]}
            meta={AR.today.minutes(task.estMinutes)}
            done={task.done}
          />
        ))}
      </div>
      {folded > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls="today-rows"
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-12 items-center gap-1.5 text-sm font-semibold"
        >
          {open ? "أظهر أقل" : `أظهر ${folded} أخرى`}
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      )}
    </section>
  );
}
