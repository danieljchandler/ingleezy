import { useState, useRef, useCallback, useEffect } from "react";
import { onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  buildReviewUpdate,
  useDueWords,
  useReviewStats,
  type DueCurriculumCard,
  type WordReview,
} from "@/hooks/useReview";
import { useReviewQueue } from "@/hooks/useReviewQueue";
import { useReviewSession } from "@/hooks/useReviewSession";
import { useReviewStyle } from "@/hooks/useReviewStyle";
import { useCurriculumWordPool } from "@/hooks/useReviewQuizPool";
import { useReviewScheduleOptions } from "@/hooks/useReviewScheduleOptions";
import { useAddXP } from "@/hooks/useGamification";
import { RootChip } from "@/components/vocab/RootChip";
import { PronunciationButton } from "@/components/review/PronunciationButton";
import { RatingButtons } from "@/components/review/RatingButtons";
import { SessionHandoff } from "@/components/review/SessionHandoff";
import { ReviewStyleSwitch } from "@/components/review/ReviewStyleSwitch";
import { QuizCardFrame, type QuizGraded, type QuizItem } from "@/components/review/QuizCardFrame";
import { QuizSessionSummary } from "@/components/review/QuizSessionSummary";
import { LightningRound } from "@/components/review/LightningRound";
import { DeckLoadFailed } from "@/components/review/DeckLoadFailed";
import { OfflineDeck } from "@/components/review/OfflineDeck";
import { cn } from "@/lib/utils";
import { SessionMeta } from "@/components/session/SessionMeta";
import { SessionFrame } from "@/components/session/SessionFrame";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { AppShell } from "@/components/layout/AppShell";
import { useDialect } from "@/contexts/DialectContext";
import { DIALECT_FLAGS, DIALECT_LABELS, dialectModuleOf } from "@/config";
import { Rating, calculateNextReview, elapsedDaysSince } from "@/lib/spacedRepetition";
import { sameScheduleCard, scheduleDirectionFor } from "@/lib/reviewOrder";
import { nextRelearn, pushRelearn, withoutServed, type RelearnEntry } from "@/lib/reviewRelearn";
import { bossBeaten, bossFor } from "@/lib/quizBossCard";
import { LADDER_THRESHOLDS, rungForMemory } from "@/lib/quizLadder";
import { addLightningWord, lightningWordFor, type LightningWord } from "@/lib/quizLightningRound";
import type { QuizAsked } from "@/lib/quizRatingFields";
import {
  EMPTY_QUIZ_SESSION,
  payComboBonus,
  recordQuizAnswer,
  type BankedBonuses,
  type QuizSessionStats,
} from "@/lib/quizSession";
import { ReviewAudioCard } from "@/components/review/ReviewAudioCard";
import { LeechHelperPanel } from "@/components/review/LeechHelperPanel";
import { useLeechPrefs } from "@/hooks/useLeechPrefs";
import { Loader2, Trophy, Brain, Sparkles, LogIn, Shuffle, Eye, Volume2, ImagePlus, PenLine, BookOpen } from "lucide-react";
import { GenerateImageDialog } from "@/components/mywords/GenerateImageDialog";
import { useReviewKeyboard } from "@/hooks/useKeyboardShortcuts";



const Review = () => {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { activeDialect } = useDialect();
  const { enabled: leechTrackingEnabled } = useLeechPrefs();
  const [mixAll, setMixAll] = useState(false);
  const { style } = useReviewStyle();
  const scheduleFor = useReviewScheduleOptions();
  const addXP = useAddXP();

  const {
    data: dueWords,
    isLoading: wordsLoading,
    isError: wordsError,
    fetchStatus: wordsFetchStatus,
    refetch,
  } = useDueWords(mixAll, {
    holdProductionBelow: style === "quiz" ? LADDER_THRESHOLDS.pictureDays : undefined,
    bossFirst: style === "quiz",
  });
  const { data: quizPool, isLoading: poolLoading } = useCurriculumWordPool(
    activeDialect,
    mixAll,
    style === "quiz",
  );
  const { data: stats } = useReviewStats(mixAll);
  const { enqueue, pendingCount, isOnline } = useReviewQueue();
  const session = useReviewSession(mixAll);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [sessionCount, setSessionCount] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [relearn, setRelearn] = useState<RelearnEntry<DueCurriculumCard>[]>([]);
  const [mainExhausted, setMainExhausted] = useState(false);
  const [quizStats, setQuizStats] = useState<QuizSessionStats>(EMPTY_QUIZ_SESSION);
  const [bankedBonuses, setBankedBonuses] = useState<BankedBonuses>([]);
  const [lightningWords, setLightningWords] = useState<LightningWord<QuizItem>[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!dueWords) return;
    setRelearn((prev) => withoutServed(prev, dueWords, sameScheduleCard));
  }, [dueWords]);

  const servingRelearn = nextRelearn(relearn, sessionCount, mainExhausted);
  const safeIndex = dueWords && dueWords.length > 0 ? Math.min(currentIndex, dueWords.length - 1) : 0;
  const activeWord = servingRelearn ? servingRelearn.card : dueWords?.[safeIndex] ?? null;

  const handleFlip = useCallback(() => setShowAnswer(true), []);
  const handleRateRef = useRef<(rating: Rating, asked?: QuizAsked | null) => void>(() => {});
  const handleRateKeyboard = useCallback((rating: Rating) => {
    handleRateRef.current(rating);
  }, []);

  useReviewKeyboard({
    showAnswer,
    onFlip: handleFlip,
    onRate: handleRateKeyboard,
    enabled: style === "flashcards" && !!dueWords && dueWords.length > 0 && !mainExhausted,
  });

  const playAudio = (url: string) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.play().catch(console.error);
  };

  const persistCurriculumAudio = useCallback(async () => {
    if (!activeWord || activeWord.audio_url) return;
    try {
      await supabase.functions.invoke("persist-word-audio", {
        body: { wordId: activeWord.id, dialect: activeWord.dialect_module ?? activeDialect },
      });
    } catch (err) {
      console.warn("Couldn't cache word audio:", err);
    }
  }, [activeWord, activeDialect]);

  const handleRate = (rating: Rating, asked?: QuizAsked | null) => {
    if (!activeWord || !dueWords) return;
    const word = activeWord;
    const wordCount = dueWords.length;
    const nextCount = sessionCount + 1;

    const direction = scheduleDirectionFor(word.card_type);
    const now = new Date();
    enqueue({
      wordId: word.id,
      rating,
      currentReview: word.review,
      direction,
      asked: asked ?? null,
    });

    const isMissed = rating === "again" || (rating === "hard" && word.repetitions === 0);
    let updatedRelearn = servingRelearn
      ? relearn.filter((entry) => entry !== servingRelearn)
      : relearn;
    if (isMissed) {
      const { update, result } = buildReviewUpdate(rating, direction, word.review, now, {
        fuzzSeed: word.id,
        ...scheduleFor(word.id),
      });
      const nextReview: WordReview = {
        ...(word.review ?? {
          id: "",
          user_id: "",
          word_id: word.id,
          ease_factor: 0,
          interval_days: 0,
          repetitions: 0,
          last_reviewed_at: null,
          next_review_at: now.toISOString(),
        }),
        ...(update as Partial<WordReview>),
      };
      const relearnWord: DueCurriculumCard = {
        ...word,
        review: nextReview,
        repetitions: result.repetitions,
        due_at: result.nextReviewAt.toISOString(),
      };
      updatedRelearn = pushRelearn(updatedRelearn, relearnWord, nextCount);
    }
    setRelearn(updatedRelearn);

    setSessionCount(nextCount);
    setShowAnswer(false);

    if (servingRelearn) {
      if (mainExhausted && updatedRelearn.length === 0) {
        setMainExhausted(false);
        setCurrentIndex(0);
        void refetch();
      }
      return;
    }

    if (currentIndex < wordCount - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else if (updatedRelearn.length > 0) {
      setMainExhausted(true);
    } else {
      setMainExhausted(false);
      setCurrentIndex(0);
      void refetch();
    }
  };
  handleRateRef.current = handleRate;

  const handleQuizGraded = (graded: QuizGraded) => {
    if (!activeWord) return;
    const prod = activeWord.card_type === "production";
    const r = activeWord.review;
    const stability = (prod ? r?.production_ease_factor : r?.ease_factor) ?? 0;
    const difficulty = (prod ? r?.production_difficulty : r?.difficulty) ?? 5.0;
    const intervalDays = (prod ? r?.production_interval_days : r?.interval_days) ?? 0;
    const reps = (prod ? r?.production_repetitions : r?.repetitions) ?? 0;
    const lastAt = prod ? r?.production_last_reviewed_at : r?.last_reviewed_at;
    const next = calculateNextReview(
      graded.rating,
      stability,
      difficulty,
      intervalDays,
      reps,
      elapsedDaysSince(lastAt),
      scheduleFor(activeWord.id),
    );
    const stepAfter = rungForMemory(
      { stability: next.stability, repetitions: next.repetitions },
      prod ? "production" : "recognition",
    ).step;
    const nextStats = recordQuizAnswer(quizStats, {
      correct: graded.correct,
      stepBefore: graded.step,
      stepAfter,
    });
    setQuizStats(nextStats);

    const { bonus, banked } = payComboBonus(nextStats.combo, bankedBonuses);
    setBankedBonuses(banked);
    if (bonus !== null) {
      addXP.mutate({ amount: bonus, reason: "quiz_combo" });
    }

    const lw = lightningWordFor(
      { correct: graded.correct, step: graded.askedStep, format: graded.format },
      graded.item,
    );
    if (lw) {
      setLightningWords((prev) => addLightningWord(prev, lw));
    }

    if (bossBeaten(graded)) {
      toast.success("بطاقة التحدي! أحسنت بإتمامها");
    }

    handleRate(graded.rating, { format: graded.format, step: graded.askedStep });
  };

  const handleToggleMix = () => {
    setMixAll((prev) => !prev);
    setCurrentIndex(0);
    setSessionCount(0);
    setShowAnswer(false);
    setRelearn([]);
    setMainExhausted(false);
  };

  if (authLoading || wordsLoading) {
    return (
      <AppShell compact>
        <div className="flex items-center justify-center py-24">
          <div className="text-center">
            <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto mb-4" />
            <p className="text-muted-foreground">جارٍ تحميل مراجعاتك...</p>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <AppShell compact>
        <div className="mb-6">
          <PageCorner />
        </div>
        <div className="text-center max-w-sm mx-auto py-12">
          <div className="w-14 h-14 rounded-xl bg-muted flex items-center justify-center mx-auto mb-6">
            <LogIn className="h-7 w-7 text-muted-foreground" />
          </div>
          <h1 className="text-xl font-bold text-foreground mb-3">تسجيل الدخول مطلوب</h1>
          <p className="text-muted-foreground mb-8">سجّل الدخول لتتبع تقدّمك بالتكرار المتباعد.</p>
          <Button onClick={() => navigate("/auth")}>
            <LogIn className="h-4 w-4 me-2" />
            سجّل الدخول للمراجعة
          </Button>
        </div>
      </AppShell>
    );
  }

  if (wordsError && (!dueWords || dueWords.length === 0)) {
    return <DeckLoadFailed onRetry={() => void refetch()} onHome={() => navigate("/")} />;
  }

  if (wordsFetchStatus === "paused" && !onlineManager.isOnline() && (!dueWords || dueWords.length === 0)) {
    return <OfflineDeck onHome={() => navigate("/")} />;
  }

  if (!dueWords || dueWords.length === 0 || (mainExhausted && !servingRelearn)) {
    // The other decks' counts load independently of this one, and they read as
    // 0 until they arrive — deciding now would flash "All caught up" before
    // forwarding. Wait for real numbers first.
    if (session.isLoading) {
      return (
        <AppShell compact>
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
          </div>
        </AppShell>
      );
    }

    // "/review" is the single entry point for the daily session, so arriving
    // with no curriculum cards shouldn't dead-end on "All caught up" while
    // other decks have work waiting — forward straight into the next one.
    // Only on arrival: if cards were rated here, show the completion state
    // first and let the learner choose to continue.
    const forwardTo = sessionCount === 0 ? session.nextDeck("curriculum") : null;
    if (forwardTo) {
      return <Navigate to={forwardTo.route} replace />;
    }

    return (
      <AppShell compact>
        <div className="flex items-center justify-between mb-6">
          <PageCorner />
          <div className="flex items-center gap-2">
            <ReviewStyleSwitch />
            <button
              onClick={handleToggleMix}
              className={`flex items-center gap-1.5 px-3 py-1.5 coarse:min-h-11 rounded-lg border text-sm font-medium transition-colors ${
                mixAll
                  ? "bg-primary/10 border-primary/30 text-primary"
                  : "bg-card border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" />
              خلط الكل
            </button>
            {sessionCount > 0 && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-card shadow-soft">
                <Trophy className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium text-foreground">{sessionCount}</span>
              </div>
            )}
          </div>
        </div>

        <SessionHandoff
          deckId="curriculum"
          session={session}
          message="راجعت كل كلمات المنهج المستحقة."
          fallbackLabel="العودة إلى الرئيسية"
          fallbackRoute="/"
        >
          <QuizSessionSummary stats={quizStats} />
          <LightningRound words={lightningWords} pool={quizPool ?? []} />
          {stats && (
            <div className="grid grid-cols-2 gap-3 mb-8">
              <div className="rounded-3xl bg-card p-4 shadow-card">
                <Brain className="h-6 w-6 text-primary mx-auto mb-2" />
                <p className="text-xl font-bold text-foreground">{stats.learnedCount}</p>
                <p className="text-xs text-muted-foreground">قيد التعلم</p>
              </div>
              <div className="rounded-3xl bg-card p-4 shadow-card">
                <Sparkles className="h-6 w-6 text-accent mx-auto mb-2" />
                <p className="text-xl font-bold text-foreground">{stats.masteredCount}</p>
                <p className="text-xs text-muted-foreground">متقنة</p>
              </div>
            </div>
          )}
        </SessionHandoff>
      </AppShell>
    );
  }

  const currentWord = activeWord;
  if (!currentWord) return null;

  // Via the module rather than the raw column: it stores the detected country
  // for Gulf clips ("Kuwaiti", "Omani"), which has no label and no flag of its
  // own, and rendering it raw showed the learner a Latin-script identifier.
  const dialectModule = dialectModuleOf(currentWord.dialect_module);
  const dialectFlag = DIALECT_FLAGS[dialectModule];
  const dialectLabel = DIALECT_LABELS[dialectModule];

  // Which schedule this card is being rated against. Audio and recognition
  // share one (see scheduleDirectionFor); production has its own, so the
  // interval preview on the rating buttons must read from the matching columns
  // or it shows the learner the wrong next-review estimate.
  const isProduction = currentWord.card_type === "production";
  const isAudio = currentWord.card_type === "audio";
  const review = currentWord.review;

  const stability = (isProduction ? review?.production_ease_factor : review?.ease_factor) ?? 0;
  const difficulty = (isProduction ? review?.production_difficulty : review?.difficulty) ?? 5.0;
  const intervalDays = (isProduction ? review?.production_interval_days : review?.interval_days) ?? 0;
  const repetitions = (isProduction ? review?.production_repetitions : review?.repetitions) ?? 0;
  const elapsedDays = elapsedDaysSince(
    isProduction ? review?.production_last_reviewed_at : review?.last_reviewed_at,
  );

  const quizItem: QuizItem = {
    id: currentWord.id,
    arabic: currentWord.word_arabic,
    english: currentWord.word_english,
    audioUrl: currentWord.audio_url,
    imageUrl: currentWord.image_url,
    dialect: currentWord.dialect_module ?? activeDialect,
    direction: isProduction ? "production" : "recognition",
    memory: { stability, repetitions },
    boss: bossFor({
      answered: sessionCount,
      position: safeIndex,
      relearn: !!servingRelearn,
      tracking: leechTrackingEnabled,
      card: {
        isLeech: !!review?.is_leech,
        lapses: (review?.lapses ?? 0) + (review?.production_lapses ?? 0),
        direction: isProduction ? "production" : "recognition",
        mnemonic: review?.mnemonic ?? null,
        pictureUrl: currentWord.image_url,
      },
    }),
  };

  const renderFlashcardBody = () => (
    <div className="mx-auto w-full max-w-sm">
      {isAudio ? (
        <ReviewAudioCard
          wordArabic={currentWord.word_arabic}
          wordEnglish={currentWord.word_english}
          audioUrl={currentWord.audio_url}
          dialect={currentWord.dialect_module ?? activeDialect}
          showAnswer={showAnswer}
          onAudioGenerated={persistCurriculumAudio}
        />
      ) : (
        <section aria-label="بطاقة الكلمة" className="rounded-[32px] bg-card px-6 pb-6 pt-5 text-center shadow-elegant">
          <div className="mb-5 inline-flex items-center justify-center gap-1.5 rounded-full bg-tint-firoza px-3 py-1 text-xs font-semibold leading-[18px] text-primary dark:text-foreground">
            {isProduction ? (
              <>
                <PenLine className="h-3.5 w-3.5" />
                قلها بالإنجليزية
              </>
            ) : (
              <>
                <BookOpen className="h-3.5 w-3.5" />
                ما معناها؟
              </>
            )}
          </div>
          {!isProduction && currentWord.image_url && (
            <div className="mb-4 rounded-2xl overflow-hidden bg-muted aspect-[4/3] flex items-center justify-center">
              <img
                src={currentWord.image_url}
                alt=""
                className="w-full h-full object-contain"
                style={currentWord.image_position ? {
                  objectPosition: currentWord.image_position.replace(' ', '% ') + '%',
                } : undefined}
              />
            </div>
          )}
          {!isProduction && (
            <div className="mb-6 flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setImageDialogOpen(true)}
                className="gap-1.5 text-muted-foreground"
              >
                <ImagePlus className="h-4 w-4" />
                {currentWord.image_url ? "أعد توليد الصورة" : "ولّد صورة"}
              </Button>
            </div>
          )}

          {isProduction ? (
            <p className="mb-5 max-w-full break-words font-naskh text-[34px] leading-[52px] text-foreground">
              {currentWord.word_arabic}
            </p>
          ) : (
            <p dir="ltr" className="mb-5 max-w-full break-words font-heading text-[50px] leading-[62px] text-foreground">
              {currentWord.word_english}
            </p>
          )}

          <div className="mb-6 flex flex-wrap items-center justify-center gap-2">
            {currentWord.audio_url && (!isProduction || showAnswer) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => playAudio(currentWord.audio_url!)}
                className="gap-1.5"
              >
                <Volume2 className="h-4 w-4" />
                الكلمة
              </Button>
            )}
          </div>

          {(!isProduction || showAnswer) && (
            <div className="mb-6">
              <PronunciationButton word={currentWord.word_english} gloss={currentWord.word_arabic} />
            </div>
          )}

          {showAnswer && (
            <div className="animate-in fade-in border-t-[1.5px] border-dashed border-border pt-4 duration-200">
              {isProduction ? (
                <p dir="ltr" className="break-words font-heading text-[36px] leading-[48px] text-foreground">
                  {currentWord.word_english}
                </p>
              ) : (
                <p className="font-naskh text-[30px] leading-[46px] text-foreground">
                  {currentWord.word_arabic}
                </p>
              )}
              <RootChip root={currentWord.word_family} className="mt-2" />
            </div>
          )}
        </section>
      )}

      {leechTrackingEnabled && review?.is_leech && review?.id && (
        <LeechHelperPanel
          kind="curriculum"
          rowId={review.id}
          arabic={currentWord.word_arabic}
          english={currentWord.word_english}
          dialect={currentWord.dialect_module ?? activeDialect}
          mnemonic={review.mnemonic ?? null}
          invalidateKeys={[["due-words"]]}
        />
      )}
    </div>
  );

  const flashcardAction = showAnswer ? (
    <RatingButtons
      onRate={(rating) => handleRate(rating)}
      stability={stability}
      difficulty={difficulty}
      intervalDays={intervalDays}
      repetitions={repetitions}
      elapsedDays={elapsedDays}
      disabled={false}
    />
  ) : (
    <div className="mx-auto w-full max-w-sm">
      <Button
        size="lg"
        onClick={() => setShowAnswer(true)}
        className="h-14 w-full gap-2 text-base"
      >
        <Eye className="h-5 w-5" />
        {isProduction ? "أظهر الإنجليزية" : "أظهر المعنى"}
      </Button>
    </div>
  );

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/")}
        position={safeIndex + 1}
        total={dueWords.length}
        trailing={
          <div className="flex items-center gap-2">
            <ReviewStyleSwitch />
            <span className="inline-flex items-center gap-1.5 text-body-sm font-bold text-primary">
              <Trophy className="h-4 w-4" />
              {sessionCount}
            </span>
          </div>
        }
        meta={
          <SessionMeta
            deckId="curriculum"
            session={session}
            position={safeIndex + 1}
            total={dueWords.length}
          >
            {mixAll && (
              <span className="ms-1.5">
                · {dialectFlag} {dialectLabel}
              </span>
            )}
            {pendingCount > 0 && (
              <span className={cn("ms-1.5", isOnline ? "" : "text-accent")}>
                · {isOnline ? `جارٍ حفظ ${pendingCount}` : `${pendingCount} بانتظار الحفظ`}
              </span>
            )}
            <button
              type="button"
              onClick={handleToggleMix}
              className={cn(
                "ms-2 underline underline-offset-2 transition-colors hover:text-foreground",
                mixAll && "text-primary",
              )}
            >
              {mixAll ? "إلغاء الخلط" : "خلط الكل"}
            </button>
          </SessionMeta>
        }
        action={style === "flashcards" ? flashcardAction : undefined}
      >
        {style === "quiz" ? (
          <div className="mx-auto w-full max-w-sm">
            <QuizCardFrame
              item={quizItem}
              pool={quizPool ?? []}
              ready={!poolLoading}
              combo={quizStats.combo}
              onGraded={handleQuizGraded}
              renderFlashcard={() => (
                <div className="space-y-6">
                  {renderFlashcardBody()}
                  {flashcardAction}
                </div>
              )}
            />
          </div>
        ) : (
          renderFlashcardBody()
        )}
      </SessionFrame>

      <GenerateImageDialog
        word={currentWord}
        open={imageDialogOpen}
        onOpenChange={setImageDialogOpen}
        onImageSaved={async (wordId, imageUrl) => {
          await supabase
            .from("vocabulary_words")
            .update({ image_url: imageUrl })
            .eq("id", wordId);
          refetch();
        }}
      />
    </AppShell>
  );
};

export default Review;
