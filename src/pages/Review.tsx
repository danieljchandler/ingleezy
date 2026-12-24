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
import { DeckLoading, DeckSignedOut } from "@/components/review/DeckNotice";
import { HeadWord } from "@/components/review/HeadWord";
import { HeldWriteSign } from "@/components/review/HeldWriteSign";
import { MnemonicPicture } from "@/components/review/MnemonicPicture";
import { CardPicture, ReviewCard } from "@/components/review/ReviewCard";
import { MenuAction, NewCardCapPicker, ReviewMenu } from "@/components/review/ReviewMenu";
import { RevealButton, ReviewStage } from "@/components/review/ReviewStage";
import { MoreAction, ReviewTool, ReviewTools } from "@/components/review/ReviewTools";
import { SessionSummary } from "@/components/review/SessionSummary";
import { QuizCardFrame, type QuizGraded, type QuizItem } from "@/components/review/QuizCardFrame";
import { QuizSessionSummary } from "@/components/review/QuizSessionSummary";
import { LightningRound } from "@/components/review/LightningRound";
import { DeckLoadFailed } from "@/components/review/DeckLoadFailed";
import { OfflineDeck } from "@/components/review/OfflineDeck";
import { SessionMeta } from "@/components/session/SessionMeta";
import { SessionFrame } from "@/components/session/SessionFrame";
import { PageCorner } from "@/components/shell/PageCorner";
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
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { useNewCardCap } from "@/hooks/useNewCardCap";
import { recordAnswer, startTally, type SessionTally } from "@/lib/sessionTally";
import { useLeechPrefs } from "@/hooks/useLeechPrefs";
import { ImagePlus, Loader2, Shuffle, Volume2 } from "lucide-react";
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
  const [tally, setTally] = useState<SessionTally>(() => startTally());
  /** Pictures drawn in this visit, so a card shows its own without a refetch reshuffling the deck. */
  const [madePictures, setMadePictures] = useState<Record<string, string>>({});
  /** The card whose missing audio the learner asked to hear. */
  const [speakWord, setSpeakWord] = useState<string | null>(null);
  const { cap: newCap, setCap: setNewCap } = useNewCardCap();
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

  const { ttsUrl: wordTtsUrl, isLoading: wordTtsLoading } = useAzureTTS({
    text: activeWord?.word_english ?? "",
    skip: !activeWord || !!activeWord.audio_url || speakWord !== activeWord.id,
    voice: "en-US-JennyNeural",
    persist: persistCurriculumAudio,
  });
  useEffect(() => {
    if (wordTtsUrl) playAudio(wordTtsUrl);
  }, [wordTtsUrl]);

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

    setTally((prev) =>
      recordAnswer(prev, {
        key: word.id,
        english: word.word_english,
        arabic: word.word_arabic,
        rating,
        at: now.getTime(),
      }),
    );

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

  const menu = (
    <ReviewMenu answered={sessionCount}>
      <NewCardCapPicker value={newCap} onChange={setNewCap} />
      <MenuAction icon={Shuffle} onClick={handleToggleMix} aria-pressed={mixAll}>
        {mixAll ? "إلغاء الخلط" : "خلط الكل"}
      </MenuAction>
    </ReviewMenu>
  );

  if (authLoading || wordsLoading) {
    return <DeckLoading />;
  }

  if (!isAuthenticated) {
    return <DeckSignedOut body="سجّل الدخول لتتبع تقدّمك بالتكرار المتباعد." />;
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
      return <DeckLoading />;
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
        <div className="mb-4 flex items-center justify-between">
          <PageCorner />
          {menu}
        </div>
        <SessionHandoff
          deckId="curriculum"
          session={session}
          message="راجعت كل كلمات المنهج المستحقة."
          fallbackLabel="العودة إلى الرئيسية"
          fallbackRoute="/"
        >
          <SessionSummary tally={tally} />
          <QuizSessionSummary stats={quizStats} />
          <LightningRound words={lightningWords} pool={quizPool ?? []} />
          {stats && (
            <dl className="grid grid-cols-2 gap-2 text-center">
              {[
                { value: stats.learnedCount, label: "قيد التعلم" },
                { value: stats.masteredCount, label: "متقنة" },
              ].map(({ value, label }) => (
                <div key={label} className="flex flex-col rounded-2xl bg-card p-4">
                  <dt className="order-2 text-[13px] leading-5 text-muted-foreground">{label}</dt>
                  <dd className="text-2xl font-bold tabular-nums text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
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
        pictureUrl: madePictures[currentWord.id] ?? review?.mnemonic_image_url ?? currentWord.image_url,
      },
    }),
  };

  const pictureUrl = madePictures[currentWord.id] ?? review?.mnemonic_image_url ?? null;
  const cardPicture = pictureUrl ?? currentWord.image_url;
  const askLabel = isProduction ? "قلها بالإنجليزية" : "ما معناها؟";
  const wordAudio = currentWord.audio_url || wordTtsUrl;

  const hearWord = () => {
    if (wordAudio) playAudio(wordAudio);
    // No recording: made now, on the learner's request, and kept for next time.
    else setSpeakWord(currentWord.id);
  };

  const cardExtras = (
    <>
      {cardPicture && (
        <CardPicture src={cardPicture} position={cardPicture === currentWord.image_url ? currentWord.image_position : null} />
      )}
      <RootChip root={currentWord.word_family} />
    </>
  );

  const flashcard = (
    <ReviewStage
      card={
        isAudio ? (
          <ReviewAudioCard
            wordArabic={currentWord.word_arabic}
            wordEnglish={currentWord.word_english}
            audioUrl={currentWord.audio_url}
            dialect={currentWord.dialect_module ?? activeDialect}
            showAnswer={showAnswer}
            onAudioGenerated={persistCurriculumAudio}
            detail="المنهج"
            onReveal={handleFlip}
            answerExtra={cardExtras}
          />
        ) : (
          <ReviewCard
            aria-label="بطاقة الكلمة"
            label={askLabel}
            detail="المنهج"
            onReveal={showAnswer ? undefined : handleFlip}
            answer={
              showAnswer && (
                <>
                  <HeadWord as="p" size="sm" text={isProduction ? currentWord.word_english : currentWord.word_arabic} />
                  {cardExtras}
                </>
              )
            }
          >
            <HeadWord
              text={isProduction ? currentWord.word_arabic : currentWord.word_english}
              size={showAnswer && cardPicture ? "md" : "lg"}
            />
          </ReviewCard>
        )
      }
      tools={
        <ReviewTools
          key={`${currentWord.id}:${currentWord.card_type}`}
          arabic={currentWord.word_arabic}
          english={currentWord.word_english}
          revealed={showAnswer}
          more={
            <>
              <MoreAction icon={ImagePlus} onClick={() => setImageDialogOpen(true)}>
                {currentWord.image_url ? "أعد توليد الصورة" : "ولّد صورة"}
              </MoreAction>
              <MnemonicPicture
                deck="word_reviews"
                id={currentWord.id}
                english={currentWord.word_english}
                imageUrl={pictureUrl}
                onMade={(url) => setMadePictures((made) => ({ ...made, [currentWord.id]: url }))}
              />
            </>
          }
        >
          {!isAudio && (
            <ReviewTool
              icon={wordTtsLoading ? Loader2 : Volume2}
              spin={wordTtsLoading}
              label="اسمعها"
              onClick={hearWord}
              // On a production card the sound is the answer.
              disabled={wordTtsLoading || (isProduction && !showAnswer)}
            />
          )}
          {(isAudio || isProduction) && !showAnswer ? null : (
            <PronunciationButton word={currentWord.word_english} gloss={currentWord.word_arabic} asTool />
          )}
        </ReviewTools>
      }
      details={
        leechTrackingEnabled && review?.is_leech && review?.id ? (
          <LeechHelperPanel
            kind="curriculum"
            rowId={review.id}
            arabic={currentWord.word_arabic}
            english={currentWord.word_english}
            dialect={currentWord.dialect_module ?? activeDialect}
            mnemonic={review.mnemonic ?? null}
            invalidateKeys={[["due-words"]]}
          />
        ) : null
      }
      action={
        showAnswer ? (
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
          <RevealButton onClick={handleFlip}>{isProduction ? "أظهر الإنجليزية" : "أظهر المعنى"}</RevealButton>
        )
      }
    />
  );

  return (
    <AppShell compact wide>
      <SessionFrame
        fill
        onExit={() => navigate("/")}
        position={safeIndex + 1}
        total={dueWords.length}
        retrying={relearn.length}
        trailing={menu}
        status={pendingCount > 0 && !isOnline && <HeldWriteSign count={pendingCount} />}
        meta={
          <SessionMeta
            deckId="curriculum"
            session={session}
            position={safeIndex + 1}
            total={dueWords.length}
            retrying={relearn.length}
          >
            {mixAll && ` · ${dialectFlag} ${dialectLabel}`}
            {pendingCount > 0 && isOnline && ` · جارٍ حفظ ${pendingCount}`}
          </SessionMeta>
        }
      >
        {style === "quiz" ? (
          <QuizCardFrame
            item={quizItem}
            pool={quizPool ?? []}
            ready={!poolLoading}
            combo={quizStats.combo}
            onGraded={handleQuizGraded}
            renderFlashcard={() => flashcard}
          />
        ) : (
          flashcard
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
