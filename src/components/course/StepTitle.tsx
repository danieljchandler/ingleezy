import type { ReactNode } from "react";
import { WordArt } from "@/components/caption";

/** The head of a lesson screen: its English name drawn big, then what to do. */
export function StepTitle({ title, word, note }: { title: string; word: string; note?: ReactNode }) {
  return (
    <header className="mb-5">
      <div className="[container-type:inline-size]">
        <WordArt word={word} arabic={title} max={3} className="text-end" />
      </div>
      <h1 className="font-heading text-[26px] font-semibold leading-10">{title}</h1>
      {note && <p className="mt-1 text-[15px] leading-7 text-muted-foreground">{note}</p>}
    </header>
  );
}
