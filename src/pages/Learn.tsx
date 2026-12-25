import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useTopic } from "@/hooks/useTopic";
import { useAllWords } from "@/hooks/useAllWords";
import { useAuth } from "@/hooks/useAuth";
import { useSubmitReview } from "@/hooks/useReview";
import { IntroCard } from "@/components/learn/IntroCard";
import { QuizCard } from "@/components/learn/QuizCard";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { SessionFrame } from "@/components/session/SessionFrame";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { isMissingRowError } from "@/lib/queryErrors";
import { supabase } from "@/integrations/supabase/client";
import { recordContinue, clearContinue } from "@/lib/continueProgress";
import { useDialect } from "@/contexts/DialectContext";
import { SoundSpotlight } from "@/components/learn/SoundSpotlight";
import { LessonPlanSection } from "@/components/learn/LessonPlanSection";
import { useLessonProgressFor, useUpsertLessonProgress } from "@/hooks/useLessonProgress";
import { CourseLesson } from "@/components/course/CourseLesson";
import { ListChecks, Sparkles } from "lucide-react";

type Phase = "intro" | "quiz";

const BATCH_SIZE = 5;

const WordLesson = () => {
  const { lessonId } = useParams<{ lessonId: string }>();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const submitReview = useSubmitReview();
  const { activeDialect } = useDialect();

  // Mixed mode: no lessonId, fetch all words shuffled
  const isMixedMode = !lessonId;
  const { data: topic, isLoading: topicLoading, error: topicError, refetch: refetchTopic } = useTopic(lessonId);
  const { data: allWords, isLoading: allWordsLoading, error: allWordsError, refetch: refetchWords } = useAllWords(true);

  const isLoading = isMixedMode ? allWordsLoading : topicLoading;
  const error = isMixedMode ? allWordsError : topicError;
  const refetch = isMixedMode ? refetchWords : refetchTopic;

  // In mixed mode, take a batch of words
  const words = useMemo(() => {
    if (isMixedMode) {
      return (allWords || []).slice(0, BATCH_SIZE);
    }
    return topic?.words || [];
  }, [isMixedMode, allWords, topic?.words]);

  // Build topic label map for mixed mode
  const topicLabelMap = useMemo(() => {
    if (!isMixedMode || !allWords) return new Map<string, string>();
    return new Map(allWords.map(w => [w.id, w.topic_name]));
  }, [isMixedMode, allWords]);
  
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("intro");
  const [sessionResults, setSessionResults] = useState({ correct: 0, total: 0 });
  const [isComplete, setIsComplete] = useState(false);

  const {
    data: savedProgress,
    isSuccess: progressLoaded,
    isFetching: progressFetching,
  } = useLessonProgressFor(isMixedMode ? undefined : lessonId);
  // Settled *and* successful. isFetched would also be true after an error and
  // for a stale cached value mid-refetch, which would let the resume lock in on
  // the wrong position and then ignore the real one.
  const progressSettled = progressLoaded && !progressFetching;
  const upsertProgress = useUpsertLessonProgress();
  // Resume once per lesson, not on every progress refetch — otherwise saving
  // progress would immediately yank the learner back to the saved index.
  const [hasResumed, setHasResumed] = useState(false);
  const [userReviews, setUserReviews] = useState<Map<string, {
    id: string;
    ease_factor: number;
    interval_days: number;
    repetitions: number;
    last_reviewed_at: string | null;
    // Non-null in the schema — every review row carries a due date.
    next_review_at: string;
  }>>(new Map());

  // Fetch existing reviews for SRS integration
  useEffect(() => {
    if (user && words.length > 0) {
      const fetchReviews = async () => {
        const wordIds = words.map(w => w.id);
        const { data: reviews } = await supabase
          .from('word_reviews')
          .select('id, word_id, ease_factor, interval_days, repetitions, last_reviewed_at, next_review_at')
          .eq('user_id', user.id)
          .in('word_id', wordIds);
        if (reviews) {
          const reviewMap = new Map(reviews.map(r => [r.word_id, {
            id: r.id,
            ease_factor: r.ease_factor,
            interval_days: r.interval_days,
            repetitions: r.repetitions,
            last_reviewed_at: r.last_reviewed_at,
            next_review_at: r.next_review_at,
          }]));
          setUserReviews(reviewMap);
        }
      };
      fetchReviews();
    }
  }, [user, words]);

  // Reset when topic changes
  useEffect(() => {
    setCurrentIndex(0);
    setPhase("intro");
    setSessionResults({ correct: 0, total: 0 });
    setIsComplete(false);
    setHasResumed(false);
  }, [lessonId]);

  // Pick up where the learner left off, on whatever device they left off on.
  //
  // Gated on the query having settled rather than on `savedProgress` being
  // truthy. A learner starting a lesson fresh has no row, so a truthiness guard
  // would leave this armed — and the first save's refetch would then fire it
  // and yank them back to the saved index mid-session.
  useEffect(() => {
    if (hasResumed || isMixedMode || words.length === 0 || !progressSettled) return;
    setHasResumed(true);
    if (!savedProgress || savedProgress.status === "completed") return;
    const resumeAt = Math.min(
      Math.max(0, savedProgress.last_word_index),
      words.length - 1,
    );
    if (resumeAt > 0) {
      setCurrentIndex(resumeAt);
      setPhase("intro");
    }
  }, [hasResumed, isMixedMode, progressSettled, savedProgress, words.length]);

  // Record "continue where you left off". localStorage stays as the fast local
  // path (it works signed-out and makes the Home card instant); lesson_progress
  // below is the durable one that survives a device change.
  useEffect(() => {
    if (isMixedMode || !lessonId || !topic || words.length === 0) return;
    if (isComplete) {
      clearContinue();
      return;
    }
    recordContinue({
      kind: "lesson",
      route: `/learn/${lessonId}`,
      title: topic.name || "Lesson",
      subtitle: `Word ${Math.min(currentIndex + 1, words.length)} of ${words.length}`,
      dialect: activeDialect,
    });
  }, [isMixedMode, lessonId, topic, words.length, currentIndex, isComplete, activeDialect]);

  // Server-side progress: how far through, and whether it's finished. Mixed mode
  // isn't a lesson, so it has nothing to record against.
  useEffect(() => {
    if (isMixedMode || !lessonId || !user || words.length === 0 || isComplete) return;
    // Never write before the resume attempt has run for THIS lesson. On mount
    // currentIndex is 0, so an early write would persist 0 and destroy the
    // saved position the learner was about to be restored to. `hasResumed` is
    // reset on every lessonId change, so it's a per-lesson readiness token.
    if (!hasResumed) return;
    upsertProgress.mutate({
      lessonId,
      lastWordIndex: currentIndex,
      wordsSeen: currentIndex + 1,
      wordsTotal: words.length,
    });
    // Deliberately keyed on the card index only: this should fire once per card
    // advance, not on every render or mutation-identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMixedMode, lessonId, user?.id, currentIndex, words.length, isComplete]);

  const handleContinueToQuiz = () => {
    setPhase("quiz");
  };

  const handleQuizAnswer = async (isCorrect: boolean) => {
    const currentWord = words[currentIndex];

    setSessionResults(prev => ({
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1
    }));

    if (isAuthenticated && user) {
      const existingReview = userReviews.get(currentWord.id);
      try {
        await submitReview.mutateAsync({
          wordId: currentWord.id,
          rating: isCorrect ? "good" : "again",
          currentReview: existingReview ? {
            id: existingReview.id,
            user_id: user.id,
            word_id: currentWord.id,
            ease_factor: existingReview.ease_factor,
            interval_days: existingReview.interval_days,
            repetitions: existingReview.repetitions,
            last_reviewed_at: existingReview.last_reviewed_at,
            next_review_at: existingReview.next_review_at,
          } : null
        });
      } catch (err) {
        console.error("Failed to submit review:", err);
      }
    }

    setTimeout(() => {
      if (currentIndex < words.length - 1) {
        setCurrentIndex(prev => prev + 1);
        setPhase("intro");
      } else {
        setIsComplete(true);
        // Score from the freshly-updated tallies, not from `sessionResults`,
        // which this render still sees at its pre-answer value.
        if (!isMixedMode && lessonId && user) {
          const correct = sessionResults.correct + (isCorrect ? 1 : 0);
          const total = sessionResults.total + 1;
          upsertProgress.mutate({
            lessonId,
            completed: true,
            wordsSeen: words.length,
            wordsTotal: words.length,
            score: total > 0 ? Math.round((correct / total) * 100) : 0,
          });
        }
      }
    }, 500);
  };

  const handleRestartSession = () => {
    setCurrentIndex(0);
    setPhase("intro");
    setSessionResults({ correct: 0, total: 0 });
    setIsComplete(false);
    // Already resumed once this visit; a deliberate restart starts at the top.
    setHasResumed(true);
  };

  if (isLoading) {
    return (
      <AppShell compact>
        <LoadingPanel variant="page" />
      </AppShell>
    );
  }

  if (error || (!isMixedMode && !topic)) {
    const missing = !isMixedMode && (!error || isMissingRowError(error));
    return (
      <AppShell compact>
        <div className="mb-3 empty:hidden"><PageCorner /></div>
        {missing ? (
          <EmptyState title="لم نجد الموضوع" action={<Button onClick={() => navigate("/")}>العودة إلى الرئيسية</Button>} />
        ) : (
          <LoadFailed title="تعذّر تحميل الكلمات" onRetry={() => void refetch()} />
        )}
      </AppShell>
    );
  }

  if (words.length === 0) {
    return (
      <AppShell compact>
        <div className="mb-3 empty:hidden"><PageCorner /></div>
        <EmptyState
          title={isMixedMode ? "لا توجد كلمات جديدة" : "لا توجد كلمات بعد"}
          body={isMixedMode ? "رأيت كل الكلمات المتاحة. جرّب المراجعة!" : "أضف مفردات من لوحة الإدارة."}
          action={<Button onClick={() => navigate("/")}>العودة إلى الرئيسية</Button>}
        />
      </AppShell>
    );
  }

  // Session complete screen
  if (isComplete) {
    const percentage = Math.round((sessionResults.correct / sessionResults.total) * 100);
    const isGreatScore = percentage >= 80;

    return (
      <AppShell compact>
        <ExerciseSummary
          title={isGreatScore ? "ممتاز!" : "جهد طيب"}
          figure={`${percentage}%`}
          caption={`${sessionResults.correct} من ${sessionResults.total} صحيحة`}
          note={isGreatScore ? "أحسنت، تقدّمك رائع" : "واصل التمرين وستتحسّن"}
          actions={
            <>
              <Button variant="outline" onClick={() => navigate("/")}>العودة إلى الرئيسية</Button>
              <Button onClick={handleRestartSession}>{isMixedMode ? "تعلّم كلمات أكثر" : "تمرّن مرة أخرى"}</Button>
            </>
          }
        >
          {/* Authored "take it outside the app" tasks. Renders only when the
              lesson was imported with a real-world prompts sheet. */}
          {!isMixedMode && (topic?.realWorldPrompts?.length ?? 0) > 0 && (
            <LessonPlanSection
              title="جرّبها اليوم"
              icon={Sparkles}
              rows={topic!.realWorldPrompts}
              defaultOpen
              blurb="استخدم ما تعلّمته في موقف حقيقي."
            />
          )}
          {!isAuthenticated && (
            <p className="mt-3 text-[15px] leading-7 text-muted-foreground">
              <Link to="/auth" className="text-foreground underline underline-offset-4">سجّل دخولك</Link> لنحفظ تقدّمك
            </p>
          )}
        </ExerciseSummary>
      </AppShell>
    );
  }

  const currentWord = words[currentIndex];
  const otherWords = words.filter(w => w.id !== currentWord.id);
  const topicLabel = isMixedMode ? topicLabelMap.get(currentWord.id) : undefined;

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/")}
        position={currentIndex + 1}
        total={words.length}
        meta={
          <>
            <span dir="ltr">{currentIndex + 1} / {words.length}</span>
            <span>{` · ${phase === "intro" ? "تعلّم" : "اختبار"}`}</span>
          </>
        }
      >
      {/* The authored lesson plan. Both sections were parsed by the importer,
          dropped at insert, and rendered nowhere until now; they're empty for
          lessons imported before that was fixed, and empty sections render
          nothing. Shown on the first card only, so they introduce the lesson
          rather than interrupting it. */}
      {!isMixedMode && currentIndex === 0 && phase === "intro" && (
        <div className="mb-4 space-y-3">
          <SoundSpotlight entries={topic?.soundSpotlight ?? []} />
          <LessonPlanSection
            title="ماذا في هذا الدرس"
            icon={ListChecks}
            rows={topic?.lessonSequence ?? []}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="py-4">
        {phase === "intro" ? (
          <IntroCard 
            word={currentWord} 
            gradient={isMixedMode ? undefined : topic?.gradient} 
            onContinue={handleContinueToQuiz}
            topicLabel={topicLabel}
          />
        ) : (
          <QuizCard 
            word={currentWord} 
            otherWords={otherWords} 
            gradient={isMixedMode ? undefined : topic?.gradient} 
            onAnswer={handleQuizAnswer}
            topicLabel={topicLabel}
          />
        )}
      </div>

      </SessionFrame>
    </AppShell>
  );
};

/**
 * A lesson of the course has parts of its own; anything else is a list of words.
 *
 * WordLesson also shows the loading and failed states. It must stay mounted
 * through both: mounting it afresh after a failure would ask again, for ever.
 */
const Learn = () => {
  const { lessonId } = useParams<{ lessonId: string }>();
  const { data: topic } = useTopic(lessonId);

  if (topic?.content && topic.words.length > 0) {
    return <CourseLesson key={topic.id} lesson={topic} content={topic.content} />;
  }
  return <WordLesson />;
};

export default Learn;
