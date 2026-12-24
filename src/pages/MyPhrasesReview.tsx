import { useState, useRef, useEffect } from "react";
import { onlineManager } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { useDueUserPhrases, useDeleteUserPhrase, type UserPhrase } from "@/hooks/useUserPhrases";
import { useReviewSession } from "@/hooks/useReviewSession";
import { useReviewStyle } from "@/hooks/useReviewStyle";
import { useSavedPhrasePool } from "@/hooks/useReviewQuizPool";
import { useReviewScheduleOptions } from "@/hooks/useReviewScheduleOptions";
import { useRateSavedPhrase, type SavedPhraseSnapshot } from "@/hooks/useReviewSavedDecks";
import { useReviewReward } from "@/hooks/useReviewReward";
import { useReviewEndOfListCheck } from "@/hooks/useReviewEndOfListCheck";
import { useAddXP } from "@/hooks/useGamification";
import { SessionHandoff } from "@/components/review/SessionHandoff";
import { SessionMeta } from "@/components/session/SessionMeta";
import { SessionFrame } from "@/components/session/SessionFrame";
import { PageCorner } from "@/components/shell/PageCorner";
import { RatingButtons } from "@/components/review/RatingButtons";
import { DeckLoading, DeckSignedOut } from "@/components/review/DeckNotice";
import { HeadWord } from "@/components/review/HeadWord";
import { JinglePanel } from "@/components/review/JinglePanel";
import { MnemonicPicture } from "@/components/review/MnemonicPicture";
import { CardPicture, ReviewCard } from "@/components/review/ReviewCard";
import { MenuAction, ReviewMenu } from "@/components/review/ReviewMenu";
import { RevealButton, ReviewStage } from "@/components/review/ReviewStage";
import { MoreAction, ReviewTool, ReviewTools } from "@/components/review/ReviewTools";
import { SavedMomentBlock } from "@/components/review/SavedMomentBlock";
import { SessionSummary } from "@/components/review/SessionSummary";
import { recordAnswer, startTally, undoAnswer, type SessionTally } from "@/lib/sessionTally";
import { PronunciationButton } from "@/components/review/PronunciationButton";
import { QuizCardFrame, type QuizGraded, type QuizItem } from "@/components/review/QuizCardFrame";
import { QuizSessionSummary } from "@/components/review/QuizSessionSummary";
import { LightningRound } from "@/components/review/LightningRound";
import { HeldWriteSign } from "@/components/review/HeldWriteSign";
import { EndOfListCheck } from "@/components/review/EndOfListCheck";
import { DeckLoadFailed } from "@/components/review/DeckLoadFailed";
import { OfflineDeck } from "@/components/review/OfflineDeck";
import { AppShell } from "@/components/layout/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Rating, calculateNextReview, elapsedDaysSince } from "@/lib/spacedRepetition";
import { nextRelearn, pushRelearn, withoutServed, type RelearnEntry } from "@/lib/reviewRelearn";
import { undoRatingInSession, type RatingTaken } from "@/lib/reviewSessionUndo";
import { phraseDirection, rungForMemory } from "@/lib/quizLadder";
import { addLightningWord, lightningWordFor, type LightningWord } from "@/lib/quizLightningRound";
import {
  EMPTY_QUIZ_SESSION,
  payComboBonus,
  recordQuizAnswer,
  type BankedBonuses,
  type QuizSessionStats,
} from "@/lib/quizSession";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { Loader2, MessageSquarePlus, Trash2, Undo2, Volume2 } from "lucide-react";
import { SentencePracticeSheet } from "@/components/practice/SentencePracticeSheet";
import { LeechHelperPanel } from "@/components/review/LeechHelperPanel";
import { useLeechPrefs } from "@/hooks/useLeechPrefs";
import { createPlayableJingleAudio, createPlayableJingleAudioFromUrl } from "@/lib/jingleAudio";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const samePhraseCard = (a: UserPhrase, b: UserPhrase) => a.id === b.id;

const MyPhrasesReview = () => {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, user } = useAuth();
  const { activeDialect } = useDialect();
  const { enabled: leechTrackingEnabled } = useLeechPrefs();
  const { style } = useReviewStyle();
  const scheduleFor = useReviewScheduleOptions();
  const { rate: ratePhrase, restore: restorePhrase } = useRateSavedPhrase();
  const { rewardRating, ratingUndone } = useReviewReward();
  const endCheck = useReviewEndOfListCheck();
  const addXP = useAddXP();
  const { data: quizPool, isLoading: poolLoading } = useSavedPhrasePool(activeDialect, false, style === "quiz");
  const {
    data: fetchedDuePhrases,
    isLoading,
    isError: phrasesError,
    fetchStatus: phrasesFetchStatus,
    refetch,
  } = useDueUserPhrases();
  const session = useReviewSession();
  const deletePhrase = useDeleteUserPhrase();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [listOverride, setListOverride] = useState<UserPhrase[] | null>(null);
  const [relearn, setRelearn] = useState<RelearnEntry<UserPhrase>[]>([]);
  const [mainExhausted, setMainExhausted] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [sessionCount, setSessionCount] = useState(0);
  const [jingleLoading, setJingleLoading] = useState(false);
  const [quizStats, setQuizStats] = useState<QuizSessionStats>(EMPTY_QUIZ_SESSION);
  const [bankedBonuses, setBankedBonuses] = useState<BankedBonuses>([]);
  const [lightningWords, setLightningWords] = useState<LightningWord<QuizItem>[]>([]);
  const [lastAction, setLastAction] = useState<null | {
    phraseId: string;
    taken: RatingTaken<UserPhrase>;
    snapshot: SavedPhraseSnapshot;
  }>(null);
  const [undoing, setUndoing] = useState(false);
  const [tally, setTally] = useState<SessionTally>(() => startTally());
  /** Pictures drawn in this visit; the row on the server already has them. */
  const [madePictures, setMadePictures] = useState<Record<string, string>>({});
  const [practiceOpen, setPracticeOpen] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ratingInFlightRef = useRef(false);

  useEffect(() => {
    if (!fetchedDuePhrases) return;
    setListOverride(null);
    setRelearn((prev) => withoutServed(prev, fetchedDuePhrases, samePhraseCard));
  }, [fetchedDuePhrases]);

  const duePhrases = listOverride ?? fetchedDuePhrases;
  const servingRelearn = nextRelearn(relearn, sessionCount, mainExhausted);
  const safeIndex =
    duePhrases && duePhrases.length > 0
      ? Math.min(currentIndex, duePhrases.length - 1)
      : 0;
  const current = servingRelearn ? servingRelearn.card : duePhrases?.[safeIndex] ?? null;

  // Persist TTS audio on first generation so subsequent reviews reuse it
  // instead of calling the AI synthesis endpoint again.
  const persistPhraseAudio = current && user && !current.phrase_audio_url
    ? async (blob: Blob) => {
        const phraseId = current.id;
        const fileName = `tts/${user.id}/phrase-${phraseId}.mp3`;
        const { error: uploadError } = await supabase.storage
          .from("flashcard-audio")
          .upload(fileName, blob, { contentType: blob.type || "audio/mpeg", upsert: true });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage.from("flashcard-audio").getPublicUrl(fileName);
        const audioUrl = `${urlData.publicUrl}?t=${Date.now()}`;
        const { error: updateError } = await (supabase.from("user_phrases") as any)
          .update({ phrase_audio_url: audioUrl })
          .eq("id", phraseId);
        if (updateError) throw updateError;
        current.phrase_audio_url = audioUrl;
      }
    : undefined;

  const { ttsUrl, isLoading: ttsLoading } = useAzureTTS({
    text: current?.phrase_english ?? "",
    skip: !current || Boolean(current?.phrase_audio_url),
    // The phrase audio is the English target — not the Arabic scaffold.
    voice: "en-US-JennyNeural",
    persist: persistPhraseAudio,
  });

  const playAudio = async (url: string, options?: { repairJingle?: boolean }) => {
    if (audioRef.current) audioRef.current.pause();
    if (options?.repairJingle) {
      try {
        const audioFile = await createPlayableJingleAudioFromUrl(url);
        const objectUrl = URL.createObjectURL(audioFile.blob);
        const audio = new Audio(objectUrl);
        audioRef.current = audio;
        audio.onended = () => URL.revokeObjectURL(objectUrl);
        audio.play().catch(() => {});
        return;
      } catch (err) {
        console.error("Jingle repair failed:", err);
        toast.error("الأنشودة تالفة — المس «أعد التوليد» لاستبدالها.");
        return;
      }
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.play().catch(() => {});
  };

  const generateJingle = async (regenerate = false) => {
    if (!current || !user) return;
    if (current.jingle_audio_url && !regenerate) {
      playAudio(current.jingle_audio_url, { repairJingle: true });
      return;
    }
    setJingleLoading(true);
    try {
      const response = await supabase.functions.invoke("generate-phrase-jingle", {
        body: {
          phrase_arabic: current.phrase_arabic,
          phrase_english: current.phrase_english,
          dialect: activeDialect,
        },
      });
      if (response.error) throw new Error(response.error.message || "Failed to generate jingle");
      const audioFile = await createPlayableJingleAudio(response.data);
      const fileName = `jingles/${user.id}/phrase-${current.id}-${Date.now()}.${audioFile.extension}`;
      const { error: uploadError } = await supabase.storage
        .from("flashcard-audio")
        .upload(fileName, audioFile.blob, { contentType: audioFile.mimeType, upsert: true });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from("flashcard-audio").getPublicUrl(fileName);
      const jingleUrl = urlData.publicUrl;
      const lyrics = (response.data as { lyrics?: string | null })?.lyrics ?? null;
      await (supabase.from("user_phrases") as any)
        .update({ jingle_audio_url: jingleUrl, jingle_lyrics: lyrics })
        .eq("id", current.id);
      current.jingle_audio_url = jingleUrl;
      current.jingle_lyrics = lyrics;
      toast.success("🎵 جاهزة — المس «تشغيل» للاستماع.");
    } catch (err: any) {
      const msg = err?.message || "";
      if (msg.includes("429")) toast.error("طلبات كثيرة — حاول بعد قليل");
      else if (msg.includes("402")) toast.error("نفد رصيد الذكاء الاصطناعي");
      else toast.error("تعذّر توليد الأنشودة");
    } finally {
      setJingleLoading(false);
    }
  };


  // Reset reveal between cards
  useEffect(() => {
    setShowAnswer(false);
  }, [current?.id]);

  const handleRate = async (rating: Rating) => {
    if (!current || !duePhrases) return;
    if (ratingInFlightRef.current) return;
    ratingInFlightRef.current = true;
    const phrase = current;
    const count = duePhrases.length;

    try {
      const { data: snapshot } = await (supabase
        .from("user_phrases")
        .select("ease_factor, difficulty, interval_days, repetitions, next_review_at, last_reviewed_at, lapses, is_leech") as any)
        .eq("id", phrase.id)
        .maybeSingle();

      const phraseSnapshot: SavedPhraseSnapshot = (snapshot as SavedPhraseSnapshot | null) ?? {
        ease_factor: phrase.ease_factor,
        difficulty: phrase.difficulty,
        interval_days: phrase.interval_days,
        repetitions: phrase.repetitions,
        next_review_at: phrase.next_review_at,
        last_reviewed_at: phrase.last_reviewed_at,
        lapses: phrase.lapses ?? 0,
        is_leech: phrase.is_leech ?? false,
      };

      const now = new Date();
      const nowIso = now.toISOString();
      const schedOptions = { ...scheduleFor(phrase.id), fuzzSeed: phrase.id };
      const nextSchedule = calculateNextReview(
        rating,
        Number(phrase.ease_factor) || 0,
        Number(phrase.difficulty) || 5,
        phrase.interval_days,
        phrase.repetitions,
        elapsedDaysSince(phrase.last_reviewed_at),
        schedOptions,
      );

      await ratePhrase.mutateAsync({
        phraseId: phrase.id,
        card: phraseSnapshot,
        rating,
        scheduleOptions: schedOptions,
      });

      rewardRating(phrase.id);

      const nextCount = sessionCount + 1;
      const isMissed = rating === "again" || (rating === "hard" && phrase.repetitions === 0);
      const withoutPopped = servingRelearn
        ? relearn.filter((entry) => entry !== servingRelearn)
        : relearn;
      const relearnPhrase: UserPhrase = {
        ...phrase,
        ease_factor: nextSchedule.stability,
        difficulty: nextSchedule.difficulty,
        interval_days: Math.max(0, Math.round(nextSchedule.intervalDays)),
        repetitions: nextSchedule.repetitions,
        next_review_at: nextSchedule.nextReviewAt.toISOString(),
        last_reviewed_at: nowIso,
        lapses: rating === "again" ? (phrase.lapses ?? 0) + 1 : (phrase.lapses ?? 0),
      };
      const pushed = isMissed
        ? { card: relearnPhrase, dueAtCount: nextCount + 7 }
        : null;
      const updatedRelearn = pushed ? [...withoutPopped, pushed] : withoutPopped;
      setRelearn(updatedRelearn);

      setLastAction(
        snapshot
          ? {
              phraseId: phrase.id,
              taken: {
                card: phrase,
                fromRelearn: servingRelearn,
                pushed,
                mainDoneBefore: mainExhausted,
              },
              snapshot: snapshot as SavedPhraseSnapshot,
            }
          : null,
      );

      setSessionCount(nextCount);
      setTally((prev) =>
        recordAnswer(prev, {
          key: phrase.id,
          english: phrase.phrase_english,
          arabic: phrase.phrase_arabic,
          rating,
          at: now.getTime(),
        }),
      );
      setShowAnswer(false);

      if (servingRelearn) {
        if (mainExhausted && updatedRelearn.length === 0) {
          void endCheck.run(refetch, () => {
            setMainExhausted(false);
            setCurrentIndex(0);
          });
        }
        return;
      }

      if (currentIndex < count - 1) {
        setCurrentIndex((p) => p + 1);
      } else if (updatedRelearn.length > 0) {
        setMainExhausted(true);
      } else {
        void endCheck.run(refetch, () => {
          setMainExhausted(false);
          setCurrentIndex(0);
        });
      }
    } catch (err) {
      console.error("Failed to save phrase rating:", err);
      toast.error("تعذّر حفظ تقييمك — ستعود البطاقة لاحقاً. حاول من جديد.");
      setShowAnswer(false);
      if (currentIndex < count - 1) {
        setCurrentIndex((p) => p + 1);
      }
    } finally {
      ratingInFlightRef.current = false;
    }
  };

  const handleQuizGraded = async (graded: QuizGraded) => {
    if (!current) return;
    const next = calculateNextReview(
      graded.rating,
      Number(current.ease_factor) || 0,
      Number(current.difficulty) || 5,
      current.interval_days,
      current.repetitions,
      elapsedDaysSince(current.last_reviewed_at),
      scheduleFor(current.id),
    );
    const direction = phraseDirection(Number(current.ease_factor) || 0);
    const stepAfter = rungForMemory(
      { stability: next.stability, repetitions: next.repetitions },
      direction,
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

    await handleRate(graded.rating);
  };

  const handleUndo = async () => {
    const target = lastAction;
    if (!target || undoing) return;
    setUndoing(true);
    try {
      await restorePhrase.mutateAsync({ phraseId: target.phraseId, snapshot: target.snapshot });
      ratingUndone(target.phraseId);
      const restored = undoRatingInSession(
        {
          list: duePhrases ?? [],
          index: safeIndex,
          relearn,
          mainDone: mainExhausted,
        },
        target.taken,
        samePhraseCard,
      );
      setListOverride(restored.list);
      setCurrentIndex(restored.index);
      setRelearn(restored.relearn);
      setMainExhausted(restored.mainDone);
      setSessionCount((p) => Math.max(0, p - 1));
      setTally(undoAnswer);
      setShowAnswer(false);
      setLastAction(null);
      toast.success("تم التراجع عن التقييم");
    } catch (err) {
      console.error("Undo failed:", err);
      toast.error("تعذّر التراجع — حاول من جديد");
    } finally {
      setUndoing(false);
    }
  };

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const confirmDelete = async () => {
    setConfirmDeleteOpen(false);
    if (!current) return;
    try {
      await deletePhrase.mutateAsync(current.id);
      toast.success("تمت إزالة العبارة");
      await refetch();
      setCurrentIndex(0);
    } catch {
      toast.error("تعذّرت إزالة العبارة");
    }
  };

  const menu = (
    <ReviewMenu answered={sessionCount}>
      {lastAction && (
        <MenuAction
          icon={undoing ? Loader2 : Undo2}
          spin={undoing}
          onClick={() => void handleUndo()}
          disabled={undoing || ratePhrase.isPaused}
        >
          تراجع عن آخر تقييم
        </MenuAction>
      )}
    </ReviewMenu>
  );

  if (authLoading || isLoading) {
    return <DeckLoading />;
  }

  if (!isAuthenticated) {
    return <DeckSignedOut body="سجّل الدخول لمراجعة عباراتك المحفوظة." />;
  }

  if (phrasesError && (!duePhrases || duePhrases.length === 0)) {
    return <DeckLoadFailed onRetry={() => void refetch()} onHome={() => navigate("/")} />;
  }

  if (phrasesFetchStatus === "paused" && !onlineManager.isOnline() && (!duePhrases || duePhrases.length === 0)) {
    return <OfflineDeck onHome={() => navigate("/")} />;
  }

  if (endCheck.checking) {
    return (
      <EndOfListCheck
        stillChecking={endCheck.stillChecking}
        failed={endCheck.failed}
        online={endCheck.online}
        kept="تقييماتك محفوظة."
        onRetry={() => void endCheck.retry()}
        onHome={() => navigate("/")}
      />
    );
  }

  if (!duePhrases || duePhrases.length === 0 || (mainExhausted && !servingRelearn)) {
    return (
      <AppShell compact>
        <div className="mb-4 flex items-center justify-between">
          <PageCorner />
          {menu}
        </div>
        <SessionHandoff
          deckId="my-phrases"
          session={session}
          message="لا توجد عبارات مستحقة للمراجعة الآن."
          fallbackLabel="العودة إلى كلماتي"
          fallbackRoute="/my-words"
        >
          <SessionSummary tally={tally} />
          <QuizSessionSummary stats={quizStats} />
          <LightningRound words={lightningWords} pool={quizPool ?? []} />
        </SessionHandoff>
      </AppShell>
    );
  }

  if (!current) return null;
  const effectiveAudio = current.phrase_audio_url || ttsUrl;
  const phraseStability = Number(current.ease_factor) || 0;
  const quizItem: QuizItem = {
    id: current.id,
    arabic: current.phrase_arabic,
    english: current.phrase_english,
    transliteration: current.phonetic_ar,
    audioUrl: current.phrase_audio_url,
    dialect: current.dialect,
    direction: phraseDirection(phraseStability),
    memory: { stability: phraseStability, repetitions: current.repetitions },
  };

  const pictureUrl = madePictures[current.id] ?? current.mnemonic_image_url ?? null;
  const reveal = () => {
    setShowAnswer(true);
    if (effectiveAudio) void playAudio(effectiveAudio);
  };

  const phraseCard = (
    <ReviewStage
      card={
        <ReviewCard
          aria-label="بطاقة العبارة"
          label="قلها بالإنجليزية"
          detail="عباراتي"
          onReveal={showAnswer ? undefined : reveal}
          answer={
            showAnswer && (
              <>
                <HeadWord as="p" size="md" text={current.phrase_english} />
                {/* phonetic_ar: the English phrase in Arabic letters, a
                    reading aid for the answer. */}
                {current.phonetic_ar && (
                  <p data-no-translate className="text-[15px] text-muted-foreground">
                    {current.phonetic_ar}
                  </p>
                )}
                {pictureUrl && <CardPicture src={pictureUrl} />}
                {current.notes && (
                  <p dir="auto" data-no-translate className="text-[13px] leading-5 text-muted-foreground">
                    {current.notes}
                  </p>
                )}
              </>
            )
          }
        >
          <HeadWord text={current.phrase_arabic} size={showAnswer ? "sm" : "lg"} />
        </ReviewCard>
      }
      tools={
        <ReviewTools
          key={current.id}
          arabic={current.phrase_arabic}
          english={current.phrase_english}
          revealed={showAnswer}
          more={
            <>
              <MoreAction icon={MessageSquarePlus} onClick={() => setPracticeOpen(true)}>
                تدرّب في جملة
              </MoreAction>
              <JinglePanel
                audioUrl={current.jingle_audio_url}
                lyrics={current.jingle_lyrics}
                loading={jingleLoading}
                onPlay={() => generateJingle()}
                onRegenerate={() => generateJingle(true)}
                sentenceContext={{ arabic: current.phrase_arabic, english: current.phrase_english }}
              />
              <MnemonicPicture
                deck="user_phrases"
                id={current.id}
                english={current.phrase_english}
                imageUrl={pictureUrl}
                onMade={(url) => setMadePictures((made) => ({ ...made, [current.id]: url }))}
              />
              <MoreAction icon={Trash2} onClick={() => setConfirmDeleteOpen(true)}>
                أزل من القائمة
              </MoreAction>
            </>
          }
        >
          <ReviewTool
            icon={ttsLoading ? Loader2 : Volume2}
            spin={ttsLoading}
            label="اسمعها"
            onClick={() => effectiveAudio && playAudio(effectiveAudio)}
            // The sound is the answer until the card is turned.
            disabled={!effectiveAudio || ttsLoading || !showAnswer}
          />
          {showAnswer && <PronunciationButton word={current.phrase_english} gloss={current.phrase_arabic} asTool />}
        </ReviewTools>
      }
      details={
        <>
          {showAnswer && <SavedMomentBlock moment={current} />}
          {leechTrackingEnabled && current.is_leech && (
            <LeechHelperPanel
              kind="phrase"
              rowId={current.id}
              arabic={current.phrase_arabic}
              english={current.phrase_english}
              transliteration={current.phonetic_ar}
              dialect={activeDialect}
              mnemonic={current.mnemonic ?? null}
              // Not the due list: it would be refetched under the session.
              invalidateKeys={[["user-phrases"]]}
            />
          )}
        </>
      }
      action={
        showAnswer ? (
          <RatingButtons
            onRate={handleRate}
            stability={phraseStability}
            difficulty={Number(current.difficulty) || 5}
            intervalDays={current.interval_days}
            repetitions={current.repetitions}
            elapsedDays={elapsedDaysSince(current.last_reviewed_at)}
            schedule={scheduleFor(current.id)}
            disabled={ratePhrase.isPending}
          />
        ) : (
          <RevealButton onClick={reveal}>أظهر الإنجليزية</RevealButton>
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
        total={duePhrases.length}
        retrying={relearn.length}
        trailing={menu}
        status={ratePhrase.isPaused && <HeldWriteSign />}
        meta={
          <SessionMeta
            deckId="my-phrases"
            session={session}
            position={safeIndex + 1}
            total={duePhrases.length}
            retrying={relearn.length}
          />
        }
      >
        {style === "quiz" ? (
          <QuizCardFrame
            item={quizItem}
            pool={quizPool ?? []}
            ready={!poolLoading}
            combo={quizStats.combo}
            onGraded={handleQuizGraded}
            renderFlashcard={() => phraseCard}
          />
        ) : (
          phraseCard
        )}
      </SessionFrame>

      <SentencePracticeSheet
        open={practiceOpen}
        onOpenChange={setPracticeOpen}
        targetArabic={current.phrase_arabic}
        targetEnglish={current.phrase_english}
      />

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>أتريد إزالة هذه العبارة؟</AlertDialogTitle>
            <AlertDialogDescription>
              ستُزال العبارة من قائمتك المحفوظة. يمكنك إضافتها من جديد لاحقاً.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              إزالة
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
};

export default MyPhrasesReview;
