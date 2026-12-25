import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import { dealTiles, isOrderCorrect } from "@/lib/courseLesson";
import type { LessonExercise } from "@/lib/lessonContent";
import { cn } from "@/lib/utils";

interface ExerciseStepProps {
  exercise: LessonExercise;
  /** Null until answered. */
  correct: boolean | null;
  onAnswer: (correct: boolean) => void;
}

/** One grammar item. The caller shows the verdict and the reason. */
export function ExerciseStep({ exercise, correct, onAnswer }: ExerciseStepProps) {
  return exercise.type === "choice" ? (
    <ChoiceExercise exercise={exercise} answered={correct !== null} onAnswer={onAnswer} />
  ) : (
    <OrderExercise exercise={exercise} correct={correct} onAnswer={onAnswer} />
  );
}

function ChoiceExercise({
  exercise,
  answered,
  onAnswer,
}: {
  exercise: Extract<LessonExercise, { type: "choice" }>;
  answered: boolean;
  onAnswer: (correct: boolean) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const parts = exercise.prompt.split("___");
  return (
    <div>
      <p className="text-[13px] leading-5 text-muted-foreground">{parts.length > 1 ? "أكمل الجملة" : "اختر الإجابة الصحيحة"}</p>
      <h1 data-no-translate dir="ltr" lang="en" className="mt-1 text-start font-english text-2xl font-semibold leading-10">
        {parts.map((part, i) => (
          <span key={i}>
            {i > 0 && <span className="mx-1 inline-block min-w-14 border-b-2 border-foreground text-center">{answered ? exercise.options[exercise.answer] : "\u00A0"}</span>}
            {part}
          </span>
        ))}
      </h1>
      {exercise.ar && <p data-no-translate dir="rtl" lang="ar" className="mt-1 font-arabic text-[15px] leading-7 text-muted-foreground">{exercise.ar}</p>}
      <div className="mt-5 space-y-2">
        {exercise.options.map((option, i) => (
          <AnswerChoice
            key={option}
            answered={answered}
            isAnswer={i === exercise.answer}
            isPicked={i === picked}
            onPick={() => {
              setPicked(i);
              onAnswer(i === exercise.answer);
            }}
          >
            {option}
          </AnswerChoice>
        ))}
      </div>
    </div>
  );
}

const TILE = "min-h-11 rounded-xl px-3.5 font-english text-[17px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function OrderExercise({
  exercise,
  correct,
  onAnswer,
}: {
  exercise: Extract<LessonExercise, { type: "order" }>;
  correct: boolean | null;
  onAnswer: (correct: boolean) => void;
}) {
  const tiles = useMemo(() => dealTiles(exercise.answer), [exercise.answer]);
  /** Places in `tiles`, since the same word can be there twice. */
  const [built, setBuilt] = useState<number[]>([]);
  const answered = correct !== null;
  return (
    <div>
      <p className="text-[13px] leading-5 text-muted-foreground">رتّب الكلمات</p>
      <h1 data-no-translate dir="rtl" lang="ar" className="mt-1 font-arabic text-2xl font-semibold leading-[42px]">{exercise.ar}</h1>
      <div
        dir="ltr"
        role="group"
        aria-label="جملتك"
        data-no-translate
        className={cn(
          "mt-5 flex min-h-[76px] flex-wrap content-start gap-2 rounded-2xl border-2 border-dashed border-border p-3",
          answered && (correct ? "border-solid border-success" : "border-solid border-destructive"),
        )}
      >
        {built.map((tile) => (
          <button
            key={tile}
            type="button"
            disabled={answered}
            onClick={() => setBuilt((b) => b.filter((t) => t !== tile))}
            className={cn(TILE, "bg-primary text-primary-foreground")}
          >
            {tiles[tile]}
          </button>
        ))}
      </div>
      {!answered && (
        <>
          <div dir="ltr" role="group" aria-label="الكلمات المتاحة" data-no-translate className="mt-3 flex min-h-[52px] flex-wrap gap-2">
            {tiles.map((text, tile) =>
              built.includes(tile) ? null : (
                <button key={tile} type="button" onClick={() => setBuilt((b) => [...b, tile])} className={cn(TILE, "bg-card hover:bg-muted")}>
                  {text}
                </button>
              ),
            )}
          </div>
          <Button
            className="mt-4 w-full"
            disabled={built.length < tiles.length}
            onClick={() => onAnswer(isOrderCorrect(exercise, built.map((t) => tiles[t])))}
          >
            تحقّق
          </Button>
        </>
      )}
      {answered && !correct && (
        <p data-no-translate dir="ltr" lang="en" className="mt-3 text-start font-english text-[17px] font-semibold leading-7">{exercise.answer}</p>
      )}
    </div>
  );
}
