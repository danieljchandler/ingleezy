import { useState, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTopic, VocabularyWord } from "@/hooks/useTopic";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { SessionFrame } from "@/components/session/SessionFrame";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { isMissingRowError } from "@/lib/queryErrors";
import { QuizCard } from "@/components/learn/QuizCard";
import { QuizResults } from "@/components/quiz/QuizResults";

interface QuizState {
  currentIndex: number;
  score: number;
  answers: { word: VocabularyWord; correct: boolean }[];
  isComplete: boolean;
}

const shuffleArray = <T,>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

const Quiz = () => {
  const { lessonId } = useParams<{ lessonId: string }>();
  const navigate = useNavigate();
  const { data: topic, isLoading, error, refetch } = useTopic(lessonId);
  
  const [round, setRound] = useState(0);
  const [quizState, setQuizState] = useState<QuizState>({
    currentIndex: 0,
    score: 0,
    answers: [],
    isComplete: false,
  });

  /**
   * Derived, not stored in an effect.
   *
   * The shuffle used to happen in a `useEffect`, which runs *after* the render
   * that first has the words. On that render `topic.words` was already long
   * enough to pass the four-word gate below while `shuffledWords` was still
   * empty, so `currentWord` was undefined and `key={currentWord.id}` threw.
   * That is every lesson the quiz can actually run — with fewer than four
   * words it returned early and never reached the crash, which is why the
   * route-coverage suite never saw it. Deriving the shuffle closes the gap
   * instead of guarding it: there is no longer a render where one exists and
   * the other does not.
   */
  const shuffledWords = useMemo<VocabularyWord[]>(
    // `round` is the re-shuffle trigger — restarting deals the same words out
    // in a fresh order rather than replaying the previous run.
    () => (round >= 0 && topic?.words?.length ? shuffleArray(topic.words) : []),
    [topic, round],
  );

  const resetQuiz = useCallback(() => {
    setRound((r) => r + 1);
    setQuizState({
      currentIndex: 0,
      score: 0,
      answers: [],
      isComplete: false,
    });
  }, []);

  const handleAnswer = (isCorrect: boolean) => {
    const currentWord = shuffledWords[quizState.currentIndex];
    const newAnswers = [...quizState.answers, { word: currentWord, correct: isCorrect }];
    const newScore = isCorrect ? quizState.score + 1 : quizState.score;
    const isLastQuestion = quizState.currentIndex >= shuffledWords.length - 1;

    setQuizState({
      currentIndex: isLastQuestion ? quizState.currentIndex : quizState.currentIndex + 1,
      score: newScore,
      answers: newAnswers,
      isComplete: isLastQuestion,
    });
  };

  const corner = <div className="mb-3 empty:hidden"><PageCorner /></div>;
  const goHome = <Button onClick={() => navigate("/")}>العودة إلى الرئيسية</Button>;

  if (isLoading) {
    return (
      <AppShell compact>
        <LoadingPanel variant="page" statusOverride="جارٍ تحميل التمرين…" />
      </AppShell>
    );
  }

  if (error || !topic) {
    return (
      <AppShell compact>
        {corner}
        {error && !isMissingRowError(error) ? (
          <LoadFailed title="تعذّر تحميل التمرين" onRetry={() => void refetch()} />
        ) : (
          <EmptyState title="لم نجد الموضوع" action={goHome} />
        )}
      </AppShell>
    );
  }

  if (topic.words.length < 4) {
    return (
      <AppShell compact>
        {corner}
        <EmptyState title="تحتاج إلى كلمات أكثر" body="الاختبار يحتاج ٤ كلمات على الأقل." action={goHome} />
      </AppShell>
    );
  }

  // Quiz complete - show results
  if (quizState.isComplete) {
    return (
      <QuizResults
        topic={topic}
        quizState={quizState}
        onRestart={resetQuiz}
        onHome={() => navigate("/")}
      />
    );
  }

  // Active quiz
  const currentWord = shuffledWords[quizState.currentIndex];
  const otherWords = shuffledWords.filter((_, i) => i !== quizState.currentIndex);

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/")}
        position={quizState.currentIndex + 1}
        total={shuffledWords.length}
        meta={
          <>
            <span dir="ltr">{quizState.currentIndex + 1} / {shuffledWords.length}</span>
            <span data-no-translate> · {topic.name_arabic}</span>
          </>
        }
      >
        <QuizCard
          key={currentWord.id}
          word={currentWord}
          otherWords={otherWords}
          gradient={topic.gradient}
          onAnswer={handleAnswer}
        />
      </SessionFrame>
    </AppShell>
  );
};

export default Quiz;
