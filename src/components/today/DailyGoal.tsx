import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDailyGoal } from "@/hooks/useDailyGoal";
import { MAX_DAILY_GOAL, MIN_DAILY_GOAL } from "@/lib/todayCompletion";

/** A thin progress line. The figure beside it says the same thing in words. */
export function GoalBar({ value, target, className }: { value: number; target: number; className?: string }) {
  const percent = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <span aria-hidden="true" className={`block h-1 overflow-hidden rounded-full bg-foreground/15 ${className ?? ""}`}>
      <span className="block h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${percent}%` }} />
    </span>
  );
}

/** Today's points against the goal. Tapping it changes the goal. */
export function DailyGoal() {
  const { xpToday, goal, setGoal } = useDailyGoal();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(String(goal));
  const wanted = Number.parseInt(draft, 10);
  const valid = Number.isFinite(wanted) && wanted >= MIN_DAILY_GOAL && wanted <= MAX_DAILY_GOAL;

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setGoal(wanted);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(String(goal));
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`هدف اليوم: ${xpToday} من ${goal} نقطة. غيّر الهدف.`}
          className="flex min-h-11 shrink-0 flex-col justify-end gap-1.5 text-[13px] leading-5 tabular-nums text-muted-foreground"
        >
          <span>{`${xpToday} من ${goal} نقطة`}</span>
          <GoalBar value={xpToday} target={goal} className="w-28" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60">
        <form onSubmit={save} className="space-y-2">
          <label htmlFor="daily-xp-goal" className="block text-sm font-semibold">هدف النقاط اليومي</label>
          <Input
            id="daily-xp-goal"
            type="number"
            inputMode="numeric"
            min={MIN_DAILY_GOAL}
            max={MAX_DAILY_GOAL}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <p className="text-xs leading-5 text-muted-foreground">من 10 إلى 1000 نقطة</p>
          <Button type="submit" className="w-full" disabled={!valid}>احفظ الهدف</Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
