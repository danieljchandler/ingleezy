import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface MeaningCheckProps {
  word: string;
  options: string[];
  answer: string;
  picked: string | null;
  onPick: (option: string) => void;
}

/** Which of these did the word mean? One try, then the right one is shown either way. */
export function MeaningCheck({ word, options, answer, picked, onPick }: MeaningCheckProps) {
  const answered = picked !== null;
  return (
    <div>
      <h2 className="text-lg font-semibold leading-8 text-foreground">
        ما معنى{" "}
        <bdi dir="ltr" lang="en" className="font-english">
          {word}
        </bdi>{" "}
        هنا؟
      </h2>
      <div className="mt-3 grid gap-2">
        {options.map((option) => {
          const right = answered && option === answer;
          const wrong = option === picked && option !== answer;
          return (
            <button
              key={option}
              type="button"
              disabled={answered}
              aria-pressed={option === picked}
              onClick={() => onPick(option)}
              className={cn(
                "flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 border-border bg-card px-4 py-2 text-start text-lg leading-8 text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !answered && "transition-colors hover:border-foreground/40",
                right && "border-success",
                wrong && "border-destructive",
                answered && !right && !wrong && "text-muted-foreground",
              )}
            >
              <span data-no-translate>{option}</span>
              {right && <Check className="h-5 w-5 shrink-0 text-success-ink" aria-hidden />}
              {wrong && <X className="h-5 w-5 shrink-0 text-destructive" aria-hidden />}
            </button>
          );
        })}
      </div>
      <p role="status" className="mt-3 min-h-7 text-[15px] leading-7 text-foreground">
        {answered && (picked === answer ? "إجابة صحيحة" : `ليست هذه. المعنى هنا: ${answer}`)}
      </p>
    </div>
  );
}
