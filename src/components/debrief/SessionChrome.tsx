import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The step checklist across the top of a guided tutor session. First written
 * for the post-video debrief; the daily recap runs the same shape of session
 * over a different set of steps, which is why it takes its labels as a prop
 * rather than knowing them.
 */

interface StepChecklistProps<S extends string> {
  steps: readonly S[];
  current: S | null;
  done: ReadonlySet<S>;
  labels: Record<S, string>;
}

export function StepChecklist<S extends string>({ steps, current, done, labels }: StepChecklistProps<S>) {
  return (
    <ol
      className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      aria-label="خطوات الجلسة"
    >
      {steps.map((step, index) => {
        const isDone = done.has(step);
        const isCurrent = step === current;
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs",
              isCurrent && "border-primary bg-primary/10 font-semibold text-primary",
              !isCurrent && isDone && "border-border bg-muted text-muted-foreground",
              !isCurrent && !isDone && "border-border text-muted-foreground",
            )}
          >
            {isDone ? <Check className="h-3 w-3" aria-label="تمّت" /> : <span aria-hidden>{index + 1}</span>}
            {labels[step]}
          </li>
        );
      })}
    </ol>
  );
}
