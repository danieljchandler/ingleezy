import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { QuizItem, QuizOutcome } from "@/lib/videoDebrief";

interface DebriefQuizCardProps {
  items: QuizItem[];
  /** Set once the quiz is finished: the card then shows what happened instead. */
  outcomes?: QuizOutcome[];
  /** Told about each answer as it is given: the session reschedules saved words from here. */
  onAnswer?: (item: QuizItem, correct: boolean) => void;
  onComplete: (outcomes: QuizOutcome[]) => void;
}

const SOURCE_LABEL: Record<QuizItem["source"], string> = {
  saved: "حفظتها",
  looked_up: "بحثت عن معناها",
  key_vocab: "كلمة مهمة في المقطع",
};

/**
 * The word quiz, one card per word.
 *
 * Each card shows the English word and the English line it was spoken in
 * (not the line's Arabic, which would give the answer away) and asks for its
 * meaning, offered in Arabic. The Arabic line arrives with the answer, so a
 * wrong pick is corrected in the sentence the learner heard it in. A word with
 * too few other meanings to choose between is asked as recall: reveal, then
 * say honestly whether you knew it.
 */
export function DebriefQuizCard({ items, outcomes, onAnswer, onComplete }: DebriefQuizCardProps) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<QuizOutcome[]>([]);

  if (outcomes) {
    const right = outcomes.filter((o) => o.correct).length;
    return (
      <div className="rounded-3xl border border-border bg-card p-4 text-sm" data-testid="debrief-quiz-summary">
        <p className="mb-2 font-semibold text-foreground">
          الاختبار: {right} من {outcomes.length} صحيحة
        </p>
        <ul className="space-y-1">
          {outcomes.map((o) => (
            <li key={o.english} className="flex items-center gap-2">
              {o.correct ? (
                <Check className="h-4 w-4 shrink-0 text-success-ink" aria-label="عرفتها" />
              ) : (
                <X className="h-4 w-4 shrink-0 text-destructive" aria-label="فاتتك" />
              )}
              <span dir="ltr" lang="en" className="font-english font-medium">
                {o.english}
              </span>
              <span className="text-muted-foreground">: {o.arabic}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const item = items[index];
  if (!item) return null;
  const recall = item.options.length === 0;
  const answered = recall ? revealed && answers.length > index : picked !== null;
  const isLast = index === items.length - 1;

  const record = (correct: boolean, chosen?: string) => {
    const outcome: QuizOutcome = { english: item.english, arabic: item.arabic, correct };
    if (!correct && chosen) outcome.chosen = chosen;
    setAnswers((prev) => [...prev, outcome]);
    onAnswer?.(item, correct);
  };

  const pick = (optionIndex: number) => {
    if (picked !== null) return;
    setPicked(optionIndex);
    record(optionIndex === item.answerIndex, item.options[optionIndex]);
  };

  const next = () => {
    if (isLast) {
      onComplete(answers);
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setRevealed(false);
  };

  return (
    <div className="rounded-3xl border-2 border-primary/30 bg-card p-4" data-testid="debrief-quiz-card">
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          الكلمة {index + 1} من {items.length}
        </span>
        <span>{SOURCE_LABEL[item.source]}</span>
      </div>

      <p dir="ltr" lang="en" className="text-center font-english text-3xl font-bold text-foreground">
        {item.english}
      </p>
      {item.sentence && (
        <p dir="ltr" lang="en" className="mt-2 text-center font-english text-base text-muted-foreground">
          {item.sentence}
        </p>
      )}

      {recall ? (
        <div className="mt-4 space-y-2">
          {!revealed ? (
            <Button className="w-full" variant="outline" onClick={() => setRevealed(true)}>
              اعرض المعنى
            </Button>
          ) : (
            <>
              <p className="text-center text-lg font-semibold text-foreground">{item.arabic}</p>
              {answers.length <= index && (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => record(false)}>
                    ليس بعد
                  </Button>
                  <Button onClick={() => record(true)}>عرفتها</Button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="mt-4 grid gap-2 sm:grid-cols-2" role="group" aria-label="ما معناها؟">
          {item.options.map((option, optionIndex) => {
            const isAnswer = optionIndex === item.answerIndex;
            const isPicked = optionIndex === picked;
            return (
              <button
                key={option}
                type="button"
                dir="rtl"
                onClick={() => pick(optionIndex)}
                disabled={picked !== null}
                className={cn(
                  "rounded-2xl border px-3 py-2 text-start text-sm transition-colors",
                  picked === null && "border-border hover:border-primary hover:bg-primary/5",
                  picked !== null && isAnswer && "border-success-ink bg-tint-sage text-foreground",
                  picked !== null && isPicked && !isAnswer && "border-destructive bg-destructive/10 text-foreground",
                  picked !== null && !isAnswer && !isPicked && "border-border opacity-60",
                )}
              >
                {option}
              </button>
            );
          })}
        </div>
      )}

      {answered && (
        <div className="mt-3 space-y-2">
          {!recall && (
            <p
              className={cn(
                "text-sm font-medium",
                picked === item.answerIndex ? "text-success-ink" : "text-destructive",
              )}
            >
              {picked === item.answerIndex ? "صحيح!" : `معناها: «${item.arabic}».`}
            </p>
          )}
          {item.sentenceArabic && <p className="text-xs text-muted-foreground">في المقطع: «{item.sentenceArabic}»</p>}
          <Button className="w-full" onClick={next}>
            {isLast ? "أنهِ الاختبار" : "الكلمة التالية"}
          </Button>
        </div>
      )}
    </div>
  );
}
