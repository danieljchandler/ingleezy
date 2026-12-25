import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Bar {
  key: string;
  /** Null draws no bar: nothing was measured, which is not the same as zero. */
  value: number | null;
  /** Under the bar. Leave some empty when there are many bars. */
  label?: string;
  /** The whole reading in words: "الخميس 24 ديسمبر: 12 مراجعة". */
  title: string;
  /** The one the eye should land on: today, this week. */
  strong?: boolean;
}

/**
 * A few numbers as bars, one ink, oldest first in the reading direction.
 *
 * The figure stands on each bar and the whole reading is in its name, so
 * nothing is read off a colour or an axis.
 */
export function BarsChart({
  label,
  bars,
  max,
  zeros = true,
  format = (value) => String(value),
}: {
  label: string;
  bars: Bar[];
  /** Top of the scale. Defaults to the tallest bar. */
  max?: number;
  /** Write the 0 of an empty day. Off when a long quiet row would be all noughts. */
  zeros?: boolean;
  format?: (value: number) => string;
}) {
  const top = max ?? Math.max(1, ...bars.map((bar) => bar.value ?? 0));
  return (
    <ol aria-label={label} className={cn("flex h-44 items-stretch", bars.length > 7 ? "gap-1" : "gap-2")}>
      {bars.map((bar) => {
        const share = bar.value === null ? 0 : Math.min(1, bar.value / top);
        return (
          <li key={bar.key} aria-label={bar.title} title={bar.title} className="group flex min-w-0 flex-1 flex-col">
            <div aria-hidden className="flex min-h-0 flex-1 flex-col justify-end border-b border-foreground/40">
              {bar.value !== null && (zeros || bar.value > 0) && (
                <span
                  className={cn(
                    "pb-1 text-center text-xs leading-4 tabular-nums",
                    bar.strong ? "font-semibold text-foreground" : "text-muted-foreground",
                  )}
                >
                  {format(bar.value)}
                </span>
              )}
              <span
                className={cn(
                  "mx-auto block w-full max-w-9 rounded-t transition-colors",
                  bar.strong ? "bg-foreground" : "bg-foreground/45 group-hover:bg-foreground/70",
                )}
                style={{ height: `${share * 78}%`, minHeight: bar.value ? 3 : 0 }}
              />
            </div>
            <span
              aria-hidden
              className={cn(
                "h-6 whitespace-nowrap pt-1.5 text-center text-xs leading-4",
                bars.length > 7 && "flex justify-center overflow-visible",
                bar.strong ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {bar.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** One row per band: its name, how much of the whole it is, and the count. */
export function ShareRows({ rows, total }: { rows: { label: ReactNode; count: number; key: string }[]; total: number }) {
  return (
    <dl>
      {rows.map(({ key, label, count }) => (
        <div key={key} className="flex min-h-9 items-center gap-3">
          <dt className="w-24 shrink-0 text-sm leading-5">{label}</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-3">
            <span aria-hidden className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-foreground"
                style={{ width: total > 0 ? `${(count / total) * 100}%` : 0, minWidth: count > 0 ? 6 : 0 }}
              />
            </span>
            <span className="w-9 shrink-0 text-end text-sm font-semibold tabular-nums">{count}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A total that only grows, as one line with its two ends named. */
export function GrowthLine({
  label,
  points,
  start,
  end,
}: {
  /** The whole reading in words, for a screen reader. */
  label: string;
  points: number[];
  start: ReactNode;
  end: ReactNode;
}) {
  const top = Math.max(1, ...points);
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 100 : 100);
  const y = (value: number) => 100 - (value / top) * 96;
  const line = points.map((value, i) => `${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
  return (
    <div>
      <svg
        role="img"
        aria-label={label}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        // Time runs the way the page reads.
        className="block h-32 w-full border-b border-foreground/40 rtl:-scale-x-100"
      >
        <polygon points={`0,100 ${line} 100,100`} className="fill-foreground/10" />
        <polyline points={line} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" className="stroke-foreground" />
      </svg>
      <div className="flex justify-between gap-4 pt-1.5 text-xs leading-5 text-muted-foreground">
        <span>{start}</span>
        <span className="font-semibold text-foreground">{end}</span>
      </div>
    </div>
  );
}
