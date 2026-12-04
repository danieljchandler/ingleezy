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
import { ReviewStyleSwitch } from "@/components/review/ReviewStyleSwitch";
import { QuizCardFrame, type QuizGraded, type QuizItem } from "@/components/review/QuizCardFrame";
import { QuizSessionSummary } from "@/components/review/QuizSessionSummary";
import { LightningRound } from "@/components/review/LightningRound";
import { HeldWriteSign } from "@/components/review/HeldWriteSign";
import { EndOfListCheck } from "@/components/review/EndOfListCheck";
import { DeckLoadFailed } from "@/components/review/DeckLoadFailed";
import { OfflineDeck } from "@/components/review/OfflineDeck";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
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
import { Loader2, Trophy, LogIn, Eye, Volume2, Trash2, Music, Play, RefreshCw, Undo2, MessageSquarePlus } from "lucide-react";
import { SentencePracticeSheet } from "@/components/practice/SentencePracticeSheet";
import { LeechHelperPanel } from "@/components/review/LeechHelperPanel";
import { useLeechPrefs } from "@/hooks/useLeechPrefs";
import { createPlayableJingleAudio, createPlayableJingleAudioFromUrl } from "@/lib/jingleAudio";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { TappableArabicText } from "@/components/shared/TappableArabicText";
import { AskAISentence } from "@/components/shared/AskAISentence";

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
  const [showLyrics, setShowLyrics] = useState(false);
  const [quizStats, setQuizStats] = useState<QuizSessionStats>(EMPTY_QUIZ_SESSION);
  const [bankedBonuses, setBankedBonuses] = useState<BankedBonuses>([]);
  const [lightningWords, setLightningWords] = useState<LightningWord<QuizItem>[]>([]);
  const [lastAction, setLastAction] = useState<null | {
    phraseId: string;
    taken: RatingTaken<UserPhrase>;
    snapshot: SavedPhraseSnapshot;
  }>(null);
  const [undoing, setUndoing] = useState(false);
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
      setShowLyrics(true);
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
    setShowLyrics(false);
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

  if (authLoading || isLoading) {
    return (
      <AppShell compact>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <AppShell compact>
        <div className="mb-6"><PageCorner /></div>
        <div className="text-center max-w-sm mx-auto py-12">
          <LogIn className="h-7 w-7 text-muted-foreground mx-auto mb-6" />
          <h1 className="text-xl font-bold mb-3">تسجيل الدخول مطلوب</h1>
          <p className="text-muted-foreground mb-8">سجّل الدخول لمراجعة عباراتك المحفوظة.</p>
          <Button onClick={() => navigate("/auth")}>
            <LogIn className="h-4 w-4 me-2" /> تسجيل الدخول
          </Button>
        </div>
      </AppShell>
    );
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
        <div className="flex items-center justify-between mb-6">
          <PageCorner />
          <div className="flex items-center gap-2">
            <ReviewStyleSwitch />
            {sessionCount > 0 && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-card shadow-soft">
                <Trophy className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">{sessionCount}</span>
              </div>
            )}
          </div>
        </div>
        <SessionHandoff
          deckId="my-phrases"
          session={session}
          message="لا توجد عبارات مستحقة للمراجعة الآن."
          fallbackLabel="العودة إلى كلماتي"
          fallbackRoute="/my-words"
        >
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

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/")}
        position={safeIndex + 1}
        total={duePhrases.length}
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
            deckId="my-phrases"
            session={session}
            position={safeIndex + 1}
            total={duePhrases.length}
          />
        }
      >

      {/* Card */}
      <div className="py-4">
        {ratePhrase.isPaused && <HeldWriteSign />}
        {style === "quiz" ? (
          <div className="mx-auto w-full max-w-sm">
            <QuizCardFrame
              item={quizItem}
              pool={quizPool ?? []}
              ready={!poolLoading}
              combo={quizStats.combo}
              onGraded={handleQuizGraded}
              renderFlashcard={() => (
                <div>
                  <div className="rounded-[32px] bg-card p-7 text-center space-y-5 shadow-elegant">
                    <p className="inline-block rounded-full bg-tint-firoza px-3 py-1 text-xs font-semibold leading-[18px] text-primary dark:text-foreground">
                      قلها بالإنجليزية
                    </p>
                    <p className="font-naskh text-[30px] leading-[46px] text-foreground">
                      {current.phrase_arabic}
                    </p>
                    {showAnswer ? (
                      <p dir="ltr" className="font-heading text-[34px] leading-[46px] text-foreground">
                        {current.phrase_english}
                      </p>
                    ) : (
                      <Button
                        variant="outline"
                        size="lg"
                        onClick={() => {
                          setShowAnswer(true);
                          if (effectiveAudio) playAudio(effectiveAudio);
                        }}
                        className="gap-2 w-full rounded-full border-2 border-primary/30 text-primary"
                      >
                        <Eye className="h-4 w-4" />
                        أظهر الإنجليزية
                      </Button>
                    )}
                  </div>
                  <div className="mt-8">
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
                  </div>
                </div>
              )}
            />
            {lastAction && (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleUndo()}
                  disabled={undoing || ratePhrase.isPaused}
                  className="gap-1.5 text-muted-foreground"
                >
                  {undoing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                  <span className="text-xs font-medium">تراجع</span>
                </Button>
              </div>
            )}
          </div>
        ) : (
        <>
        <div className="mx-auto w-full max-w-sm">
          <div className="rounded-[32px] bg-card p-7 text-center space-y-5 shadow-elegant">
            <p className="inline-block rounded-full bg-tint-firoza px-3 py-1 text-xs font-semibold leading-[18px] text-primary dark:text-foreground">
              قلها بالإنجليزية
            </p>
            <p
              className="font-naskh text-[30px] leading-[46px] text-foreground"
            >
              {current.phrase_arabic}
            </p>

            {showAnswer ? (
              <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-4 pt-2">
                <p dir="ltr" className="font-heading text-[34px] leading-[46px] text-foreground">
                  {current.phrase_english}
                </p>
                {/* transliteration carries phonetic_ar — the English phrase in
                    Arabic letters, a reading aid for the answer. */}
                {current.phonetic_ar && (
                  <p className="text-sm text-primary/80">{current.phonetic_ar}</p>
                )}
                {current.notes && (
                  <p className="text-xs text-muted-foreground italic">{current.notes}</p>
                )}

                <div className="flex justify-center">
                  <AskAISentence
                    arabic={current.phrase_arabic}
                    english={current.phrase_english}
                    variant="chip"
                  />
                </div>


                {/* Circular play + secondary actions */}
                <div className="flex flex-col items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => effectiveAudio && playAudio(effectiveAudio)}
                    disabled={!effectiveAudio || ttsLoading}
                    aria-label="شغّل الصوت"
                    className="h-14 w-14 rounded-full flex items-center justify-center bg-primary text-primary-foreground shadow-elegant transition-all hover:scale-105 active:scale-95 disabled:opacity-50"
                  >
                    {ttsLoading ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : (
                      <Volume2 className="h-6 w-6" />
                    )}
                  </button>

                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => generateJingle()}
                      disabled={jingleLoading}
                      className="gap-1.5 rounded-full"
                    >
                      {jingleLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : current.jingle_audio_url ? (
                        <Play className="h-4 w-4" />
                      ) : (
                        <Music className="h-4 w-4" />
                      )}
                      {jingleLoading ? "جارٍ الإنشاء..." : current.jingle_audio_url ? "شغّل الأنشودة" : "ولّد أنشودة"}
                    </Button>

                    {current.jingle_audio_url && !jingleLoading && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full"
                        onClick={() => generateJingle(true)}
                        title="أعد توليد الأنشودة"
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                </div>

                {current.jingle_audio_url && current.jingle_lyrics && (
                  <div className="mt-2">
                    {showLyrics ? (
                      <div className="rounded-2xl bg-muted p-3 text-left animate-in fade-in duration-200">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            كلمات الأنشودة
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowLyrics(false)}
                            className="text-[10px] text-muted-foreground hover:text-foreground"
                          >
                            إخفاء
                          </button>
                        </div>
                        <div
                          className="text-sm leading-relaxed font-arabic space-y-1"
                          dir="rtl"
                        >
                          {current.jingle_lyrics.split(/\r?\n/).map((line, i) => (
                            line.trim() ? (
                              <TappableArabicText
                                key={i}
                                text={line}
                                source="jingle-lyrics"
                                sentenceContext={{ arabic: current.phrase_arabic, english: current.phrase_english }}
                              />
                            ) : (
                              <div key={i} className="h-2" />
                            )
                          ))}
                        </div>

                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowLyrics(true)}
                        className="gap-1.5 text-muted-foreground text-xs"
                      >
                        أظهر الكلمات
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <Button
                variant="outline"
                size="lg"
                onClick={() => {
                  setShowAnswer(true);
                  if (effectiveAudio) playAudio(effectiveAudio);
                }}
                className="gap-2 w-full rounded-full border-2 border-primary/30 text-primary hover:bg-primary/10 hover:border-primary/50"
              >
                <Eye className="h-4 w-4" />
                أظهر الإنجليزية
              </Button>
            )}
          </div>


          {leechTrackingEnabled && current.is_leech && (
            <LeechHelperPanel
              kind="phrase"
              rowId={current.id}
              arabic={current.phrase_arabic}
              english={current.phrase_english}
              transliteration={current.phonetic_ar}
              dialect={activeDialect}
              mnemonic={current.mnemonic ?? null}
              invalidateKeys={[["user-phrases-due"], ["user-phrases"]]}
            />
          )}

          <div className="flex justify-end mt-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmDeleteOpen(true)}
              className="text-muted-foreground hover:text-destructive gap-1.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              أزل من القائمة
            </Button>
          </div>
        </div>

        {/* Self rating */}
        <div className="mt-8">
          <RatingButtons
            onRate={handleRate}
            stability={Number(current.ease_factor) || 0}
            difficulty={Number(current.difficulty) || 5}
            intervalDays={current.interval_days}
            repetitions={current.repetitions}
            elapsedDays={elapsedDaysSince(current.last_reviewed_at)}
            schedule={scheduleFor(current.id)}
            disabled={ratePhrase.isPending}
          />
          <div className="mt-4 flex justify-center gap-2 flex-wrap">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPracticeOpen(true)}
              className="gap-1.5 text-muted-foreground"
              title="تدرّب على استخدام العبارة في جملة"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span className="text-xs font-medium">تدرّب في جملة</span>
            </Button>
            {lastAction && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleUndo()}
                disabled={undoing || ratePhrase.isPaused}
                className="gap-1.5 text-muted-foreground"
                title="تراجع عن آخر تقييم"
              >
                {undoing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                <span className="text-xs font-medium">تراجع</span>
              </Button>
            )}
          </div>
        </div>
        </>
        )}
      </div>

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
      </SessionFrame>
    </AppShell>
  );
};

export default MyPhrasesReview;
