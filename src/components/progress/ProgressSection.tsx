import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A headed block of the Progress pages: a rule, what it is, and one line on how to read it. */
export function ProgressSection({
  title,
  note,
  action,
  children,
  className,
}: {
  title: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="flex items-end justify-between gap-3 border-b border-foreground/70 pb-1.5">
        <h2 className="font-sans text-lg font-semibold leading-7">{title}</h2>
        {action}
      </div>
      {note && <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Two to four plain figures in a row, under a section head. */
export function Figures({ items }: { items: { value: ReactNode; label: ReactNode }[] }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {items.map(({ value, label }, i) => (
        <div key={i} className="flex flex-col-reverse">
          <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
          <dd className="font-display text-2xl font-bold leading-8 tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
