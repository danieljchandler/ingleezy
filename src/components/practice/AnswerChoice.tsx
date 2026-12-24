import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { quizOptionClass } from "@/components/review/quizOption";
import { cn } from "@/lib/utils";

interface AnswerChoiceProps {
  children: ReactNode;
  /** The option's meaning, under it. */
  gloss?: ReactNode;
  answered: boolean;
  isAnswer: boolean;
  isPicked: boolean;
  onPick: () => void;
  /** Arabic options: a meaning to pick rather than the English being studied. */
  arabic?: boolean;
}

/**
 * One full-width answer, the same in every exercise: big enough for a thumb,
 * green when right, amber when the pick was wrong, with a tick or a cross so
 * the colour is never the only sign. The text is what is being learned, so the
 * interface translator leaves it alone.
 */
export function AnswerChoice({ children, gloss, answered, isAnswer, isPicked, onPick, arabic = false }: AnswerChoiceProps) {
  const Mark = answered && isAnswer ? Check : answered && isPicked ? X : null;
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={answered}
      data-no-translate
      className={cn(
        "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start",
        quizOptionClass({ answered, isAnswer, isPicked }),
      )}
    >
      <span className="min-w-0 flex-1">
        <span
          dir={arabic ? "rtl" : "ltr"}
          lang={arabic ? "ar" : "en"}
          className={cn("block break-words text-start text-[17px] font-semibold leading-7", arabic ? "font-arabic" : "font-english")}
        >
          {children}
        </span>
        {gloss && (
          <span dir="rtl" lang="ar" className="block font-arabic text-sm leading-6 opacity-80">
            {gloss}
          </span>
        )}
      </span>
      {Mark && <Mark className="h-5 w-5 shrink-0" aria-hidden />}
    </button>
  );
}
