import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useDialect } from "@/contexts/DialectContext";
import { Button } from "@/components/ui/button";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import { Loader2 } from "lucide-react";

interface QuizChoice {
  english: string;
  /** Dialect-Arabic gloss of the choice — a safety net, not the task. */
  arabic: string;
  correct: boolean;
}

interface QuizQuestion {
  question_english: string;
  question_arabic: string;
  choices: QuizChoice[];
  /** Why the answer is right, in the learner's dialect Arabic. */
  explanation: string;
}

interface ArticleQuizProps {
  article: {
    title_english: string;
    body_english: string;
    title_arabic: string;
    summary_arabic: string;
  };
}

export const ArticleQuiz = ({ article }: ArticleQuizProps) => {
  const { activeDialect } = useDialect();
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [currentQ, setCurrentQ] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [failed, setFailed] = useState(false);

  const startQuiz = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data, error } = await supabase.functions.invoke("souq-news-quiz", {
        body: {
          dialect: activeDialect,
          title_english: article.title_english,
          body_english: article.body_english,
          title_arabic: article.title_arabic,
          summary_arabic: article.summary_arabic,
        },
      });
      if (error) throw error;
      if (data?.questions && Array.isArray(data.questions)) {
        setQuestions(data.questions);
        setCurrentQ(0);
        setSelected(null);
        setScore(0);
        setFinished(false);
      } else {
        setFailed(true);
      }
    } catch (e) {
      console.error("Quiz error:", e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = (idx: number) => {
    if (selected !== null) return;
    setSelected(idx);
    if (questions![currentQ].choices[idx].correct) {
      setScore((s) => s + 1);
    }
  };

  const nextQuestion = () => {
    if (currentQ < questions!.length - 1) {
      setCurrentQ((q) => q + 1);
      setSelected(null);
    } else {
      setFinished(true);
    }
  };

  const reset = () => {
    setQuestions(null);
    setCurrentQ(0);
    setSelected(null);
    setScore(0);
    setFinished(false);
  };

  // Not started
  if (!questions) {
    return (
      <div className="space-y-2">
        <Button variant="outline" onClick={startQuiz} disabled={loading} className="w-full">
          {loading && <Loader2 className="animate-spin" />}
          {loading ? "نكتب الأسئلة…" : "اختبر فهمك"}
        </Button>
        {failed && (
          <p role="alert" className="text-sm text-muted-foreground">تعذّرت كتابة الأسئلة. حاول مرة أخرى.</p>
        )}
      </div>
    );
  }

  // Finished
  if (finished) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-4 rounded-3xl bg-accent p-4 text-accent-foreground">
          <p dir="ltr" className="font-display text-4xl font-bold leading-none tabular-nums">
            {score}/{questions.length}
          </p>
          <p className="text-[15px] leading-6">
            {score === questions.length
              ? "ممتاز! فهمت المقال كله."
              : score >= Math.ceil(questions.length / 2)
              ? "جيد، واصل القراءة."
              : "أعد قراءة المقال ثم جرّب مرة أخرى."}
          </p>
        </div>
        <Button variant="outline" onClick={reset} className="w-full">
          أغلق الاختبار
        </Button>
      </div>
    );
  }

  // Active question
  const q = questions[currentQ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[13px] text-muted-foreground">
        <p>{`سؤال ${currentQ + 1} من ${questions.length}`}</p>
        <p>{`${score} صحيحة`}</p>
      </div>

      {/* Question — English is the task, the dialect gloss the safety net. */}
      <div data-no-translate>
        <p dir="ltr" lang="en" className="font-english text-lg font-semibold leading-7 text-foreground">
          {q.question_english}
        </p>
        <p dir="rtl" lang="ar" className="font-arabic text-sm leading-6 text-muted-foreground">
          {q.question_arabic}
        </p>
      </div>

      <div className="space-y-2">
        {q.choices.map((choice, idx) => (
          <AnswerChoice
            key={idx}
            gloss={choice.arabic}
            answered={selected !== null}
            isAnswer={choice.correct}
            isPicked={selected === idx}
            onPick={() => handleSelect(idx)}
          >
            {choice.english}
          </AnswerChoice>
        ))}
      </div>

      {/* Explanation + Next */}
      {selected !== null && (
        <div className="space-y-3">
          <p dir="rtl" lang="ar" data-no-translate className="font-arabic text-[15px] leading-7 text-foreground">
            {q.explanation}
          </p>
          <Button onClick={nextQuestion} className="w-full">
            {currentQ < questions.length - 1 ? "السؤال التالي" : "اعرض النتيجة"}
          </Button>
        </div>
      )}
    </div>
  );
};
