import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface Stat {
  value: ReactNode;
  label: string;
  to?: string;
}

/** Two to four figures on one red band: the level, the words, what is due. */
export function StatBand({ stats, className }: { stats: Stat[]; className?: string }) {
  return (
    <dl className={cn("flex overflow-hidden rounded-[28px] bg-accent text-accent-foreground", className)}>
      {stats.map(({ value, label, to }, i) => {
        const body = (
          <>
            <dd className="order-1 font-display text-3xl font-bold leading-9 tabular-nums">{value}</dd>
            <dt className="order-2 text-[13px] leading-5">{label}</dt>
          </>
        );
        const shape = cn(
          "relative flex flex-1 flex-col items-center px-2 py-4 text-center",
          i > 0 && "border-s border-accent-foreground/20",
        );
        return (
          <div key={label} className={shape}>
            {body}
            {to && <Link to={to} aria-label={label} className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-foreground" />}
          </div>
        );
      })}
    </dl>
  );
}
