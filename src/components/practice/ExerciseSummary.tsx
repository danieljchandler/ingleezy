import type { ReactNode } from "react";

interface ExerciseSummaryProps {
  /** What just ended: "أنهيت التمرين!". */
  title: ReactNode;
  /** The figure on the band: "80%", "4/5". */
  figure: ReactNode;
  /** What the figure counts. */
  caption?: ReactNode;
  /** One plain sentence about how it went. */
  note?: ReactNode;
  /** Anything worth keeping from the round: misses, standing, points. */
  children?: ReactNode;
  /** One or two buttons, the main one last. */
  actions: ReactNode;
  titleAs?: "h1" | "h2";
}

/** The end of an exercise: the score on the red band, then what to do next. */
export function ExerciseSummary({ title, figure, caption, note, children, actions, titleAs: Title = "h1" }: ExerciseSummaryProps) {
  return (
    <section className="mx-auto max-w-xl py-4">
      <Title className="font-heading text-[28px] font-semibold leading-[42px] text-foreground">{title}</Title>
      <div className="mt-3 rounded-[28px] bg-accent px-5 py-6 text-accent-foreground">
        <p dir="ltr" className="text-end font-display text-6xl font-bold leading-none tabular-nums">{figure}</p>
        {caption && <p className="mt-2 text-[15px] leading-6">{caption}</p>}
      </div>
      {note && <p className="mt-4 text-[15px] leading-7 text-foreground">{note}</p>}
      {children && <div className="mt-3">{children}</div>}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row [&>*]:flex-1">{actions}</div>
    </section>
  );
}
