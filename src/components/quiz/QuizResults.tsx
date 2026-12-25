import { TopicWithWords, VocabularyWord } from "@/hooks/useTopic";
import { Check, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { Button } from "@/components/ui/button";

interface QuizResultsProps {
  topic: TopicWithWords;
  quizState: {
    score: number;
    answers: { word: VocabularyWord; correct: boolean; userAnswer?: string }[];
  };
  onRestart: () => void;
  onHome: () => void;
}

export const QuizResults = ({ topic, quizState, onRestart, onHome }: QuizResultsProps) => {
  const total = quizState.answers.length;
  /**
   * Zero answers is not zero percent.
   *
   * `score / answers.length` is 0/0 for an empty quiz, and every band
   * comparison against NaN is false, so the chain fell through to the worst
   * one: "حاول مرة أخرى!" over "NaN% correct". A topic whose words were all
   * deleted, or a quiz abandoned before the first answer, landed there — and
   * the learner was told they had failed a quiz they never took.
   */
  const percentage = total > 0 ? Math.round((quizState.score / total) * 100) : 0;

  let message = "";

  if (total === 0) {
    message = "لا توجد أسئلة تُحتسب";
  } else if (percentage === 100) {
    message = "ممتاز! كامل الدرجة";
  } else if (percentage >= 80) {
    message = "أحسنت! عمل رائع";
  } else if (percentage >= 60) {
    message = "جيد! جهد طيب";
  } else if (percentage >= 40) {
    message = "واصل التمرين!";
  } else {
    message = "حاول مرة أخرى!";
  }

  return (
    <AppShell compact>
      <ExerciseSummary
        title={message}
        figure={<>{quizState.score} / {total}</>}
        caption={total > 0 ? `${percentage}% صحيحة` : undefined}
        actions={
          <>
            <Button onClick={onRestart} variant="outline">حاول مرة أخرى</Button>
            <Button onClick={onHome}>العودة إلى المواضيع</Button>
          </>
        }
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-foreground/70 pb-1.5">
          <h2 className="font-sans text-lg font-semibold leading-7">راجع إجاباتك</h2>
          <span data-no-translate className="text-[15px] leading-7 text-muted-foreground">{topic.name_arabic}</span>
        </div>
        <ul data-no-translate>
          {quizState.answers.map((answer, index) => {
            const Icon = answer.correct ? Check : X;
            return (
              <li key={index} className="flex min-h-14 items-center gap-3 border-b border-border py-2">
                <Icon className={answer.correct ? "h-5 w-5 shrink-0 text-success" : "h-5 w-5 shrink-0 text-destructive"} aria-hidden />
                <p dir="rtl" lang="ar" className="min-w-0 flex-1 font-arabic text-[17px] leading-8">{answer.word.word_arabic}</p>
                <p dir="ltr" lang="en" className="min-w-0 text-end font-english text-[17px] font-semibold leading-7">
                  {!answer.correct && answer.userAnswer && (
                    <del className="me-2 font-normal text-destructive">{answer.userAnswer}</del>
                  )}
                  <span>{answer.word.word_english}</span>
                </p>
              </li>
            );
          })}
        </ul>
      </ExerciseSummary>
    </AppShell>
  );
};
