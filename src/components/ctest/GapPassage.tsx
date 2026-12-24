import { useRef } from "react";
import { cn } from "@/lib/utils";
import type { CTestPassage, PassageScore } from "@/lib/cTest";

interface GapPassageProps {
  passage: CTestPassage;
  answers: readonly string[];
  onAnswer: (index: number, value: string) => void;
  /** Set once checked: the gaps turn into the finished words. */
  score: PassageScore | null;
  onSubmit: () => void;
}

/** The passage with its holes in it. The dashes in a hole are the letters missing. */
export function GapPassage({ passage, answers, onAnswer, score, onSubmit }: GapPassageProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  return (
    <p dir="ltr" lang="en" className="max-w-[62ch] font-english text-xl leading-[3rem]">
      {passage.pieces.map((piece, i) => {
        if ("text" in piece) return <span key={i}>{piece.text}</span>;
        const gap = passage.gaps[piece.gap];
        const right = score?.results[piece.gap];
        const typed = answers[piece.gap]?.trim();
        return (
          <span key={i} className="whitespace-nowrap">
            {piece.before}
            {gap.stem}
            {score ? (
              <span className={cn("border-b-2 font-semibold", right ? "border-success" : "border-destructive")}>
                {!right && typed && (
                  <del className="me-1 font-normal text-muted-foreground">
                    <span className="sr-only">كتبت: </span>
                    {typed}
                  </del>
                )}
                {gap.answer}
              </span>
            ) : (
              <input
                ref={(el) => (inputs.current[piece.gap] = el)}
                value={answers[piece.gap] ?? ""}
                onChange={(e) => onAnswer(piece.gap, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  const next = inputs.current[piece.gap + 1];
                  if (next) next.focus();
                  else onSubmit();
                }}
                aria-label={`أكمل ${gap.stem}، الفراغ ${piece.gap + 1} من ${passage.gaps.length}`}
                placeholder={"_".repeat(gap.answer.length)}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                // Room for the answer and a letter to spare.
                style={{ width: `calc(${gap.answer.length + 1}ch + 1rem)` }}
                className="ms-0.5 h-10 rounded-lg border-2 border-border bg-card px-1.5 align-middle text-xl text-foreground placeholder:text-muted-foreground/60 focus-visible:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            )}
            {piece.after}
          </span>
        );
      })}
    </p>
  );
}
