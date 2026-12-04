import { useState, useRef, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useUpdateUserVocabularyImage } from "@/hooks/useUserVocabulary";
import { useDialect } from "@/contexts/DialectContext";
import { PageCorner } from "@/components/shell/PageCorner";
import { RatingButtons } from "@/components/review/RatingButtons";
import { AppShell } from "@/components/layout/AppShell";
import { Loader2, Trophy, LogIn, Eye, Volume2, Music, RefreshCw, Sparkles, Play, Quote, Undo2, MessageSquarePlus } from "lucide-react";
import { SentencePracticeSheet } from "@/components/practice/SentencePracticeSheet";
import { LeechHelperPanel } from "@/components/review/LeechHelperPanel";
import { SiblingWordsPanel } from "@/components/review/SiblingWordsPanel";
import { RootFamilySheet } from "@/components/vocab/RootFamilySheet";
import { useLeechPrefs } from "@/hooks/useLeechPrefs";
import { GenerateImageDialog } from "@/components/mywords/GenerateImageDialog";
import { PronunciationButton } from "@/components/review/PronunciationButton";
import { TappableArabicText } from "@/components/shared/TappableArabicText";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { ReviewStyleSwitch } from "@/components/review/ReviewStyleSwitch";
import { QuizCardFrame, type QuizGraded, type QuizItem } from "@/components/review/QuizCardFrame";
import { QuizSessionSummary } from "@/components/review/QuizSessionSummary";
import { LightningRound } from "@/components/review/LightningRound";
import { HeldWriteSign } from "@/components/review/HeldWriteSign";
import { EndOfListCheck } from "@/components/review/EndOfListCheck";
import { DeckLoadFailed } from "@/components/review/DeckLoadFailed";
import { OfflineDeck } from "@/components/review/OfflineDeck";

import { Button } from "@/components/ui/button";
import { Rating, calculateNextReview, elapsedDaysSince } from "@/lib/spacedRepetition";
import { useReviewScheduleOptions } from "@/hooks/useReviewScheduleOptions";
import { useReviewStyle } from "@/hooks/useReviewStyle";
import { useSavedWordPool } from "@/hooks/useReviewQuizPool";
import { useRateSavedWord, type SavedWordSnapshot } from "@/hooks/useReviewSavedDecks";
import { useReviewReward } from "@/hooks/useReviewReward";
import { useReviewEndOfListCheck } from "@/hooks/useReviewEndOfListCheck";
import { useAddXP } from "@/hooks/useGamification";
import { buildReviewOrder, sameScheduleCard, scheduleDirectionFor, type CardDirection } from "@/lib/reviewOrder";
import { nextRelearn, pushRelearn, withoutServed, type RelearnEntry } from "@/lib/reviewRelearn";
import { undoRatingInSession, type RatingTaken } from "@/lib/reviewSessionUndo";
import { bossBeaten, bossFor, withBossFirst } from "@/lib/quizBossCard";
import { holdsProduction, rungForMemory } from "@/lib/quizLadder";
import { addLightningWord, lightningWordFor, type LightningWord } from "@/lib/quizLightningRound";
import {
  EMPTY_QUIZ_SESSION,
  payComboBonus,
  recordQuizAnswer,
  type BankedBonuses,
  type QuizSessionStats,
} from "@/lib/quizSession";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { showCapToastIfLimited } from "@/lib/handleCapResponse";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { ReviewClozeCard } from "@/components/review/ReviewClozeCard";
import { useTranscriptCloze } from "@/hooks/useTranscriptCloze";
import { useNewCardCap, NEW_CAP_OPTIONS, formatCap } from "@/hooks/useNewCardCap";
import { useRemainingNewCardBudget, useClaimNewCard } from "@/hooks/useNewCardBudget";
import { useReviewSession } from "@/hooks/useReviewSession";
import { SessionHandoff } from "@/components/review/SessionHandoff";
import { SessionMeta } from "@/components/session/SessionMeta";
import { SessionFrame } from "@/components/session/SessionFrame";
import { createPlayableJingleAudio, createPlayableJingleAudioFromUrl } from "@/lib/jingleAudio";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Shared with the curriculum deck via src/lib/reviewOrder.ts. This deck doesn't
// serve `audio` cards yet, but the ordering treats every direction alike.
type CardType = CardDirection;

interface DueCard {
  id: string;
  word_arabic: string;
  word_english: string;
  // active SRS fields for the chosen direction
  ease_factor: number;
  difficulty: number;
  interval_days: number;
  repetitions: number;
  due_at: string;
  last_reviewed_at: string | null;
  card_type: CardType;
  // production lock state (used when rating recognition)
  production_locked: boolean;
  word_audio_url: string | null;
  sentence_audio_url: string | null;
  image_url: string | null;
  jingle_audio_url: string | null;
  jingle_lyrics: string | null;
  sentence_text: string | null;
  sentence_english: string | null;
  lapses: number;
  production_lapses: number;
  is_leech: boolean;
  mnemonic: string | null;
  word_family: string | null;
  /**
   * The card's own dialect. Carried because a mixed-dialect session serves all
   * three decks at once, so the app's active dialect cannot say which one this
   * card belongs to — and family siblings are scoped per card.
   */
  dialect: string;
  transliteration: string | null;
}

interface RawRow {
  id: string;
  word_arabic: string;
  word_english: string;
  transliteration: string | null;
  ease_factor: number;
  difficulty: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  production_ease_factor: number;
  production_difficulty: number;
  production_interval_days: number;
  production_repetitions: number;
  production_next_review_at: string | null;
  production_last_reviewed_at: string | null;
  word_audio_url: string | null;
  sentence_audio_url: string | null;
  image_url: string | null;
  jingle_audio_url: string | null;
  jingle_lyrics: string | null;
  sentence_text: string | null;
  sentence_english: string | null;
  lapses: number | null;
  production_lapses: number | null;
  is_leech: boolean | null;
  mnemonic: string | null;
  word_family: string | null;
  dialect: string | null;
}

const MyWordsReview = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { activeDialect } = useDialect();
  /**
   * Review every dialect at once, as MyWordsSection's "Mixed" toggle promises.
   *
   * That toggle counts across all dialects but used to open a bare
   * /review/my-words, and this deck reads the globally active dialect — so a
   * learner told "Review 3 due" across three modules arrived at a session
   * holding only one of them, with nothing on either screen explaining the gap.
   */
  const mixAll = searchParams.get("mixed") === "1";
  const { enabled: leechTrackingEnabled } = useLeechPrefs();
  const { style } = useReviewStyle();
  const scheduleFor = useReviewScheduleOptions();
  const { rate: rateSavedWord, restore: restoreSavedWord } = useRateSavedWord();
  const { rewardRating, ratingUndone } = useReviewReward();
  const endCheck = useReviewEndOfListCheck();
  const addXP = useAddXP();
  const { data: quizPool, isLoading: poolLoading } = useSavedWordPool(activeDialect, mixAll, style === "quiz");
  const { cap: newCap, setCap: setNewCap } = useNewCardCap();
  const { remaining: remainingNewBudget } = useRemainingNewCardBudget(newCap);
  const claimNewCard = useClaimNewCard();
  const session = useReviewSession();
  const queryClient = useQueryClient();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [listOverride, setListOverride] = useState<DueCard[] | null>(null);
  const [relearn, setRelearn] = useState<RelearnEntry<DueCard>[]>([]);
  const [mainExhausted, setMainExhausted] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [sessionCount, setSessionCount] = useState(0);
  const [jingleLoading, setJingleLoading] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [quizStats, setQuizStats] = useState<QuizSessionStats>(EMPTY_QUIZ_SESSION);
  const [bankedBonuses, setBankedBonuses] = useState<BankedBonuses>([]);
  const [lightningWords, setLightningWords] = useState<LightningWord<QuizItem>[]>([]);
  /** Canonical family key of the family sheet, or null when it is closed. */
  const [familyKey, setFamilyKey] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<null | {
    cardId: string;
    cardType: CardType;
    wasFirstSessionRating: boolean;
    taken: RatingTaken<DueCard>;
    snapshot: SavedWordSnapshot;
  }>(null);
  const [undoing, setUndoing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackAudioUrlRef = useRef<string | null>(null);
  const ratingInFlightRef = useRef(false);
  const ratedCardsRef = useRef(new Set<string>());
  const updateImage = useUpdateUserVocabularyImage();

  const playAudio = async (url: string, options?: { repairJingle?: boolean }) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (fallbackAudioUrlRef.current) {
      URL.revokeObjectURL(fallbackAudioUrlRef.current);
      fallbackAudioUrlRef.current = null;
    }
    if (options?.repairJingle) {
      try {
        const audioFile = await createPlayableJingleAudioFromUrl(url);
        const repairedUrl = URL.createObjectURL(audioFile.blob);
        fallbackAudioUrlRef.current = repairedUrl;
        const repairedAudio = new Audio(repairedUrl);
        audioRef.current = repairedAudio;
        await repairedAudio.play();
        return;
      } catch (repairErr) {
        console.error("Jingle audio repair failed:", repairErr);
        toast.error(
          repairErr instanceof Error && repairErr.message.includes("regenerate")
            ? "ملف الأنشودة تالف. المس «أعد توليد الأنشودة» لاستبداله."
            : "Couldn't play that audio. Try regenerating it.",
        );
        return;
      }
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    try {
      await audio.play();
    } catch (err: any) {
      console.error("Audio playback error:", err);
      if (err?.name === "NotAllowedError") return;
      toast.error("تعذّر تشغيل الصوت. جرّب إعادة توليده.");
    }
  };

  useEffect(() => {
    return () => {
      if (fallbackAudioUrlRef.current) URL.revokeObjectURL(fallbackAudioUrlRef.current);
    };
  }, []);

  const { data: fetchedDueWords, isLoading, isError: wordsError, fetchStatus: wordsFetchStatus, refetch } = useQuery({
    queryKey: [
      "user-vocabulary-due-words",
      user?.id,
      mixAll ? "all" : activeDialect,
      style,
      newCap,
      remainingNewBudget,
    ],
    queryFn: async (): Promise<DueCard[]> => {
      if (!user) return [];
      const now = new Date().toISOString();

      // Fetch all rows that are due in either direction. We do two queries
      // and merge so each direction can be tagged independently.
      const baseSelect =
        "id, word_arabic, word_english, ease_factor, difficulty, interval_days, repetitions, next_review_at, last_reviewed_at, production_ease_factor, production_difficulty, production_interval_days, production_repetitions, production_next_review_at, production_last_reviewed_at, word_audio_url, sentence_audio_url, image_url, jingle_audio_url, jingle_lyrics, sentence_text, sentence_english, lapses, production_lapses, is_leech, mnemonic, word_family, dialect";

      // PostgREST caps unbounded selects at 1000 rows, and large decks pass that
      // easily. Page through so a big backlog doesn't silently truncate (which
      // looked like cards failing to load).
      const PAGE = 1000;
      const fetchAllPages = async (
        build: (from: number, to: number) => any,
      ): Promise<RawRow[]> => {
        const out: RawRow[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await build(from, from + PAGE - 1);
          if (error) throw error;
          const page = (data ?? []) as RawRow[];
          out.push(...page);
          if (page.length < PAGE) break;
        }
        return out;
      };

      const recogRows = await fetchAllPages((from, to) => {
        let q = (supabase
          .from("user_vocabulary")
          .select(baseSelect)
          .eq("user_id", user.id)
          .lte("next_review_at", now)
          .order("next_review_at", { ascending: true })
          .range(from, to) as any);
        if (!mixAll) q = q.eq("dialect", activeDialect);
        return q;
      });

      const prodRows = await fetchAllPages((from, to) => {
        let q = (supabase
          .from("user_vocabulary")
          .select(baseSelect)
          .eq("user_id", user.id)
          .not("production_next_review_at", "is", null)
          .lte("production_next_review_at", now)
          .order("production_next_review_at", { ascending: true })
          .range(from, to) as any);
        if (!mixAll) q = q.eq("dialect", activeDialect);
        return q;
      });


      const cards: DueCard[] = [];
      for (const r of (recogRows || []) as RawRow[]) {
        cards.push({
          id: r.id,
          word_arabic: r.word_arabic,
          word_english: r.word_english,
          transliteration: null,
          ease_factor: r.ease_factor,
          difficulty: r.difficulty ?? 5.0,
          interval_days: r.interval_days,
          repetitions: r.repetitions,
          due_at: r.next_review_at,
          last_reviewed_at: r.last_reviewed_at,
          card_type: "recognition",
          production_locked: r.production_next_review_at === null,
          word_audio_url: r.word_audio_url,
          sentence_audio_url: r.sentence_audio_url,
          image_url: r.image_url,
          jingle_audio_url: r.jingle_audio_url,
          jingle_lyrics: (r as any).jingle_lyrics ?? null,
          sentence_text: r.sentence_text,
          sentence_english: r.sentence_english,
          lapses: r.lapses ?? 0,
          production_lapses: r.production_lapses ?? 0,
          is_leech: r.is_leech ?? false,
          mnemonic: r.mnemonic,
          word_family: (r as any).word_family ?? null,
          dialect: r.dialect ?? activeDialect,
        });
      }
      for (const r of (prodRows || []) as RawRow[]) {
        if (style === "quiz" && holdsProduction(Number(r.ease_factor) || 0)) continue;
        cards.push({
          id: r.id,
          word_arabic: r.word_arabic,
          word_english: r.word_english,
          transliteration: null,
          ease_factor: r.production_ease_factor,
          difficulty: r.production_difficulty ?? 5.0,
          interval_days: r.production_interval_days,
          repetitions: r.production_repetitions,
          due_at: r.production_next_review_at!,
          last_reviewed_at: r.production_last_reviewed_at,
          card_type: "production",
          production_locked: false,
          word_audio_url: r.word_audio_url,
          sentence_audio_url: r.sentence_audio_url,
          image_url: r.image_url,
          jingle_audio_url: r.jingle_audio_url,
          jingle_lyrics: (r as any).jingle_lyrics ?? null,
          sentence_text: r.sentence_text,
          sentence_english: r.sentence_english,
          lapses: r.lapses ?? 0,
          production_lapses: r.production_lapses ?? 0,
          is_leech: r.is_leech ?? false,
          mnemonic: r.mnemonic,
          word_family: (r as any).word_family ?? null,
          dialect: r.dialect ?? activeDialect,
        });
      }

      const ordered = buildReviewOrder(cards, {
        newCardCap: Math.min(newCap, remainingNewBudget),
      });
      return style === "quiz"
        ? withBossFirst(ordered, (card) => ({
            isLeech: card.is_leech,
            lapses: card.lapses + card.production_lapses,
            direction: scheduleDirectionFor(card.card_type),
          }))
        : ordered;
    },
    enabled: !!user,
    refetchOnWindowFocus: false,
    refetchOnReconnect: (query) => (query.state.status === "error" ? "always" : false),
    staleTime: 5 * 60 * 1000,
    gcTime: 0,
  });

  useEffect(() => {
    if (!fetchedDueWords) return;
    setListOverride(null);
    setRelearn((prev) => withoutServed(prev, fetchedDueWords, sameScheduleCard));
  }, [fetchedDueWords]);

  const dueWords = listOverride ?? fetchedDueWords;
  const servingRelearn = nextRelearn(relearn, sessionCount, mainExhausted);
  const safeIndex = dueWords && dueWords.length > 0 ? Math.min(currentIndex, dueWords.length - 1) : 0;
  const currentWord = servingRelearn ? servingRelearn.card : dueWords?.[safeIndex] ?? null;
  const isProduction = currentWord?.card_type === "production";

  // Session breakdown for the New / Review header chips
  const remainingFromIndex = (dueWords || []).slice(currentIndex);
  const newRemaining = remainingFromIndex.filter((c) => c.repetitions === 0).length;
  const reviewRemaining = remainingFromIndex.length - newRemaining;

  // Cloze variant: blank the ENGLISH word inside its English sentence, with
  // English distractors — the learner's target language fills the gap.
  //
  // Robustness: some saved cards have `word_arabic` / `word_english` swapped
  // (e.g. an Arabic gloss in `word_english`). Pick whichever side actually
  // contains Latin characters so the multiple-choice options never end up
  // in Arabic when English is the only logical answer. The Arabic side rides
  // along for the answer line.
  const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const pickEnglish = (a?: string | null, b?: string | null): string | null => {
    if (a && /[A-Za-z]/.test(a) && !ARABIC_RE.test(a)) return a;
    if (b && /[A-Za-z]/.test(b) && !ARABIC_RE.test(b)) return b;
    return null;
  };
  const currentEnglish = currentWord
    ? pickEnglish(currentWord.word_english, currentWord.word_arabic)
    : null;
  const currentArabic = currentWord
    ? (currentEnglish === currentWord.word_english ? currentWord.word_arabic : currentWord.word_english)
    : null;
  const distractorPool = (dueWords || [])
    .map((d) => pickEnglish(d.word_english, d.word_arabic))
    .filter((w): w is string => !!w && w.toLowerCase() !== currentEnglish?.toLowerCase());
  // The English sentence lives in sentence_english; sentence_text carries the
  // Arabic translation (column names are Arabic-era, semantics flipped).
  const sentenceHasOwnWord =
    !!currentWord?.sentence_english &&
    !!currentEnglish &&
    currentWord.sentence_english.toLowerCase().includes(currentEnglish.toLowerCase());
  // The card's own example sentence wins when it has one; this is the fallback
  // that finds a real English sentence elsewhere. Only asked for when the card
  // cannot supply its own, so a word saved with context costs no extra query.
  const { data: transcriptCloze } = useTranscriptCloze({
    wordEnglish: currentEnglish,
    dialect: activeDialect,
    enabled: !isProduction && !sentenceHasOwnWord,
  });
  const clozeSentenceText = sentenceHasOwnWord
    ? currentWord!.sentence_english!
    : transcriptCloze?.english ?? null;
  const clozeSentenceArabic = sentenceHasOwnWord
    ? currentWord?.sentence_text ?? null
    : transcriptCloze?.arabic ?? null;
  const clozeFromTranscript = !sentenceHasOwnWord && !!transcriptCloze;
  const useCloze =
    !isProduction &&
    !!currentEnglish &&
    !!clozeSentenceText &&
    distractorPool.length >= 3 &&
    currentIndex % 2 === 0;

  // TTS fallback when no recorded word_audio_url is available.
  // When generated for the first time, upload the blob to storage and
  // persist the URL on the card so subsequent reviews skip the TTS call.
  const persistWordAudio = currentWord && user && !currentWord.word_audio_url
    ? async (blob: Blob) => {
        const wordId = currentWord.id;
        const fileName = `tts/${user.id}/word-${wordId}.mp3`;
        const { error: uploadError } = await supabase.storage
          .from("flashcard-audio")
          .upload(fileName, blob, { contentType: blob.type || "audio/mpeg", upsert: true });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage.from("flashcard-audio").getPublicUrl(fileName);
        const audioUrl = `${urlData.publicUrl}?t=${Date.now()}`;
        const { error: updateError } = await supabase
          .from("user_vocabulary")
          .update({ word_audio_url: audioUrl })
          .eq("id", wordId);
        if (updateError) throw updateError;
        queryClient.setQueriesData<DueCard[] | undefined>(
          { queryKey: ["user-vocabulary-due-words"] },
          (prev) => prev?.map((c) => (c.id === wordId ? { ...c, word_audio_url: audioUrl } : c)),
        );
      }
    : undefined;

  const { ttsUrl: wordTtsUrl, isLoading: wordTtsLoading } = useAzureTTS({
    text: currentWord?.word_english ?? "",
    skip: !currentWord || Boolean(currentWord.word_audio_url),
    // The word audio is the English target — not the Arabic scaffold.
    voice: "en-US-JennyNeural",
    persist: persistWordAudio,
  });

  const effectiveWordAudio = currentWord?.word_audio_url || wordTtsUrl;

  // Reset reveal state on card change
  useEffect(() => {
    setShowAnswer(false);
    setShowContext(false);
    setShowLyrics(false);
  }, [currentWord?.id, currentWord?.card_type]);

  // Audio never autoplays on card change. The learner taps to hear the word —
  // this preserves the recall exercise: on a production card the English audio
  // IS the answer, so it only plays on demand or at reveal.

  const generateJingle = async (word: DueCard, regenerate = false) => {
    if (!user) return;
    if (word.jingle_audio_url && !regenerate) {
      playAudio(word.jingle_audio_url, { repairJingle: true });
      return;
    }
    setJingleLoading(true);
    try {
      const response = await supabase.functions.invoke("generate-word-jingle", {
        body: {
          word_arabic: word.word_arabic,
          word_english: word.word_english,
          dialect: activeDialect,
        },
      });
      if (showCapToastIfLimited(response.error, response.data)) {
        setJingleLoading(false);
        return;
      }
      if (response.error) throw new Error(response.error.message || "Failed to generate jingle");
      const audioFile = await createPlayableJingleAudio(response.data);
      const fileName = `jingles/${user.id}/${word.id}-${Date.now()}.${audioFile.extension}`;
      const { error: uploadError } = await supabase.storage
        .from("flashcard-audio")
        .upload(fileName, audioFile.blob, { contentType: audioFile.mimeType, upsert: true });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from("flashcard-audio").getPublicUrl(fileName);
      const jingleUrl = urlData.publicUrl;
      const lyrics = (response.data as { lyrics?: string | null })?.lyrics ?? null;
      await supabase
        .from("user_vocabulary")
        .update({ jingle_audio_url: jingleUrl, jingle_lyrics: lyrics } as any)
        .eq("id", word.id);
      // Patch the cached list in place so we don't refetch + reorder the queue
      // while the user is listening to the freshly generated jingle.
      queryClient.setQueriesData<DueCard[] | undefined>(
        { queryKey: ["user-vocabulary-due-words"] },
        (prev) =>
          prev?.map((c) =>
            c.id === word.id ? { ...c, jingle_audio_url: jingleUrl, jingle_lyrics: lyrics } : c,
          ),
      );
      setShowLyrics(true);
      toast.success("🎵 جاهزة — المس «شغّل الأنشودة» للاستماع.");
    } catch (err: any) {
      console.error("Jingle generation error:", err);
      if (err?.message?.includes("Rate limit") || err?.message?.includes("429")) {
        toast.error("طلبات كثيرة — حاول بعد قليل");
      } else if (err?.message?.includes("402") || err?.message?.includes("Credits")) {
        toast.error("نفد رصيد الذكاء الاصطناعي");
      } else {
        toast.error("تعذّر توليد الأنشودة");
      }
    } finally {
      setJingleLoading(false);
    }
  };

  const handleRate = async (rating: Rating) => {
    if (!currentWord || !dueWords) return;
    if (ratingInFlightRef.current) return;
    ratingInFlightRef.current = true;
    const card = currentWord;
    const wordCount = dueWords.length;

    try {
      const { data: snapshot } = await supabase
        .from("user_vocabulary")
        .select(
          "ease_factor, difficulty, interval_days, repetitions, next_review_at, last_reviewed_at, lapses, production_ease_factor, production_difficulty, production_interval_days, production_repetitions, production_next_review_at, production_last_reviewed_at, production_lapses, is_leech",
        )
        .eq("id", card.id)
        .maybeSingle();

      const side = scheduleDirectionFor(card.card_type);
      const cardKey = `${card.id}:${side}`;
      const now = new Date();
      const nowIso = now.toISOString();
      const schedOptions = { ...scheduleFor(card.id), fuzzSeed: card.id };

      // Build only the active side when DB returned no snapshot; never synthesize
      // opposite-side production/recognition columns and skip Undo if snapshot is null.
      const cardSnapshot: SavedWordSnapshot = (snapshot as SavedWordSnapshot | null) ??
        (side === "production"
          ? {
              ease_factor: 0,
              difficulty: 5,
              interval_days: 0,
              repetitions: 0,
              next_review_at: nowIso,
              last_reviewed_at: null,
              lapses: card.lapses,
              production_ease_factor: card.ease_factor,
              production_difficulty: card.difficulty,
              production_interval_days: card.interval_days,
              production_repetitions: card.repetitions,
              production_next_review_at: card.due_at,
              production_last_reviewed_at: card.last_reviewed_at,
              production_lapses: card.production_lapses,
              is_leech: card.is_leech,
            }
          : {
              ease_factor: card.ease_factor,
              difficulty: card.difficulty,
              interval_days: card.interval_days,
              repetitions: card.repetitions,
              next_review_at: card.due_at,
              last_reviewed_at: card.last_reviewed_at,
              lapses: card.lapses,
              production_ease_factor: 0,
              production_difficulty: 5,
              production_interval_days: 0,
              production_repetitions: 0,
              production_next_review_at: null,
              production_last_reviewed_at: null,
              production_lapses: card.production_lapses,
              is_leech: card.is_leech,
            });

      const wasFirstSessionRating = card.repetitions === 0 && !ratedCardsRef.current.has(cardKey);
      const nextSchedule = calculateNextReview(
        rating,
        card.ease_factor,
        card.difficulty ?? 5.0,
        card.interval_days,
        card.repetitions,
        elapsedDaysSince(card.last_reviewed_at),
        schedOptions,
      );

      await rateSavedWord.mutateAsync({
        wordId: card.id,
        card: cardSnapshot,
        rating,
        side,
        productionLocked: card.production_locked,
        scheduleOptions: schedOptions,
      });

      ratedCardsRef.current.add(cardKey);
      rewardRating(cardKey);
      if (wasFirstSessionRating) claimNewCard.mutate();

      const nextCount = sessionCount + 1;
      const isMissed = rating === "again" || (rating === "hard" && card.repetitions === 0);
      const withoutPopped = servingRelearn
        ? relearn.filter((entry) => entry !== servingRelearn)
        : relearn;
      const relearnCard: DueCard = {
        ...card,
        ease_factor: nextSchedule.stability,
        difficulty: nextSchedule.difficulty,
        interval_days: Math.max(0, Math.round(nextSchedule.intervalDays)),
        repetitions: nextSchedule.repetitions,
        due_at: nextSchedule.nextReviewAt.toISOString(),
        last_reviewed_at: nowIso,
        lapses: rating === "again" && side === "recognition" ? card.lapses + 1 : card.lapses,
        production_lapses:
          rating === "again" && side === "production"
            ? card.production_lapses + 1
            : card.production_lapses,
      };
      const pushed = isMissed
        ? { card: relearnCard, dueAtCount: nextCount + 7 }
        : null;
      const updatedRelearn = pushed ? [...withoutPopped, pushed] : withoutPopped;
      setRelearn(updatedRelearn);

      setLastAction(
        snapshot
          ? {
              cardId: card.id,
              cardType: card.card_type,
              wasFirstSessionRating,
              taken: {
                card,
                fromRelearn: servingRelearn,
                pushed,
                mainDoneBefore: mainExhausted,
              },
              snapshot: snapshot as SavedWordSnapshot,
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

      if (currentIndex < wordCount - 1) {
        setCurrentIndex((prev) => prev + 1);
      } else if (updatedRelearn.length > 0) {
        setMainExhausted(true);
      } else {
        void endCheck.run(refetch, () => {
          setMainExhausted(false);
          setCurrentIndex(0);
        });
      }
    } catch (err) {
      console.error("Failed to save review rating:", err);
      toast.error("تعذّر حفظ تقييمك — ستعود البطاقة لاحقاً. حاول من جديد.");
      setShowAnswer(false);
      if (currentIndex < wordCount - 1) {
        setCurrentIndex((prev) => prev + 1);
      }
    } finally {
      ratingInFlightRef.current = false;
    }
  };

  const handleQuizGraded = async (graded: QuizGraded) => {
    if (!currentWord) return;
    const next = calculateNextReview(
      graded.rating,
      currentWord.ease_factor,
      currentWord.difficulty ?? 5.0,
      currentWord.interval_days,
      currentWord.repetitions,
      elapsedDaysSince(currentWord.last_reviewed_at),
      scheduleFor(currentWord.id),
    );
    const stepAfter = rungForMemory(
      { stability: next.stability, repetitions: next.repetitions },
      isProduction ? "production" : "recognition",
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

    await handleRate(graded.rating);
  };

  const handleUndo = async () => {
    const target = lastAction;
    if (!target || undoing) return;
    setUndoing(true);
    try {
      const cardKey = `${target.cardId}:${scheduleDirectionFor(target.cardType)}`;
      await restoreSavedWord.mutateAsync({ wordId: target.cardId, snapshot: target.snapshot });
      if (target.wasFirstSessionRating) {
        ratedCardsRef.current.delete(cardKey);
      }
      ratingUndone(cardKey);
      const restored = undoRatingInSession(
        {
          list: dueWords ?? [],
          index: safeIndex,
          relearn,
          mainDone: mainExhausted,
        },
        target.taken,
        sameScheduleCard,
      );
      setListOverride(restored.list);
      setCurrentIndex(restored.index);
      setRelearn(restored.relearn);
      setMainExhausted(restored.mainDone);
      setSessionCount((prev) => Math.max(0, prev - 1));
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

  if (authLoading || isLoading) {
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
        <div className="mb-6"><PageCorner /></div>
        <div className="text-center max-w-sm mx-auto py-12">
          <LogIn className="h-7 w-7 text-muted-foreground mx-auto mb-6" />
          <h1 className="text-xl font-bold text-foreground mb-3">تسجيل الدخول مطلوب</h1>
          <p className="text-muted-foreground mb-8">سجّل الدخول لمراجعة كلماتك.</p>
          <Button onClick={() => navigate("/auth")}>
            <LogIn className="h-4 w-4 me-2" /> تسجيل الدخول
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

  if (!dueWords || dueWords.length === 0 || (mainExhausted && !servingRelearn)) {
    return (
      <AppShell compact>
        <div className="flex items-center justify-between mb-6">
          <PageCorner />
          <div className="flex items-center gap-2">
            <ReviewStyleSwitch />
            {sessionCount > 0 && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-card shadow-soft">
                <Trophy className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium text-foreground">{sessionCount}</span>
              </div>
            )}
          </div>
        </div>
        <SessionHandoff
          deckId="my-words"
          session={session}
          message="لا توجد كلمات محفوظة مستحقة للمراجعة الآن."
          fallbackLabel="العودة إلى كلماتي"
          fallbackRoute="/my-words"
        >
          <QuizSessionSummary stats={quizStats} />
          <LightningRound words={lightningWords} pool={quizPool ?? []} />
        </SessionHandoff>
      </AppShell>
    );
  }

  if (!currentWord) return null;

  const quizItem: QuizItem = {
    id: currentWord.id,
    arabic: currentArabic ?? currentWord.word_arabic,
    english: currentEnglish ?? currentWord.word_english,
    transliteration: currentWord.transliteration,
    audioUrl: currentWord.word_audio_url,
    imageUrl: currentWord.image_url,
    sentence: currentWord.sentence_english
      ? {
          english: currentWord.sentence_english,
          arabic: currentWord.sentence_text,
          audioUrl: null,
        }
      : null,
    dialect: currentWord.dialect,
    direction: isProduction ? "production" : "recognition",
    memory: { stability: currentWord.ease_factor, repetitions: currentWord.repetitions },
    boss: bossFor({
      answered: sessionCount,
      position: safeIndex,
      relearn: !!servingRelearn,
      tracking: leechTrackingEnabled,
      card: {
        isLeech: currentWord.is_leech,
        lapses: currentWord.lapses + currentWord.production_lapses,
        direction: isProduction ? "production" : "recognition",
        mnemonic: currentWord.mnemonic,
        pictureUrl: currentWord.image_url,
      },
    }),
  };

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/")}
        position={safeIndex + 1}
        total={dueWords.length}
        trailing={
          <div className="flex items-center gap-2">
            <ReviewStyleSwitch />
            {/* How many unseen cards this session may introduce. Nothing else
                in the app calls setNewCap, so losing this control locks every
                learner to whatever value happens to be persisted — the default
                ten for a new one, and no way back from "unlimited" for anyone
                who had set it. It sat in the header this frame replaced. */}
            <Select value={String(newCap)} onValueChange={(v) => setNewCap(Number(v) as never)}>
              <SelectTrigger
                className="h-8 w-auto gap-1 px-2.5 text-xs font-medium"
                aria-label="بطاقات جديدة لكل جلسة"
                title="بطاقات جديدة لكل جلسة"
              >
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                <SelectValue>{formatCap(newCap)}/اليوم</SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                {NEW_CAP_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)} className="text-xs">
                    {formatCap(n)} جديدة / جلسة
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="inline-flex items-center gap-1.5 text-body-sm font-bold text-primary">
              <Trophy className="h-4 w-4" />
              {sessionCount}
            </span>
          </div>
        }
        meta={
          <SessionMeta
            deckId="my-words"
            session={session}
            position={safeIndex + 1}
            total={dueWords.length}
          >
          <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground mt-1">
          <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {newRemaining} جديدة
          </span>
          <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          {reviewRemaining} مراجعة
          </span>
          </div>
          </SessionMeta>
        }
      >

      {/* Card */}
      <div className="py-4">
        {rateSavedWord.isPaused && <HeldWriteSign />}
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
                  <div className="rounded-3xl bg-card p-8 text-center shadow-soft">
                    {!isProduction && currentWord.image_url && (
                      <div className="mb-4 rounded-lg overflow-hidden bg-muted aspect-[4/3] flex items-center justify-center">
                        <img src={currentWord.image_url} alt="" className="w-full h-full object-contain" />
                      </div>
                    )}
                    <p dir="ltr" className="font-heading text-[36px] leading-[48px] text-foreground mb-3">
                      {isProduction && !showAnswer ? "" : currentWord.word_english}
                    </p>
                    {isProduction && !showAnswer && (
                      <p className="font-naskh text-[30px] leading-[46px] text-foreground mb-4">
                        {currentWord.word_arabic}
                      </p>
                    )}
                    {showAnswer ? (
                      <p className="text-xl text-muted-foreground mb-4">
                        {isProduction ? currentWord.word_english : currentWord.word_arabic}
                      </p>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowAnswer(true)}
                        className="gap-1.5 text-muted-foreground"
                      >
                        <Eye className="h-4 w-4" />
                        {isProduction ? "أظهر الإنجليزية" : "أظهر المعنى"}
                      </Button>
                    )}
                  </div>
                  <div className="mt-8">
                    <RatingButtons
                      onRate={handleRate}
                      stability={currentWord.ease_factor}
                      difficulty={currentWord.difficulty ?? 5.0}
                      intervalDays={currentWord.interval_days}
                      repetitions={currentWord.repetitions}
                      elapsedDays={elapsedDaysSince(currentWord.last_reviewed_at)}
                      schedule={scheduleFor(currentWord.id)}
                      disabled={rateSavedWord.isPending}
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
                  disabled={undoing || rateSavedWord.isPaused}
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
          {useCloze ? (
            <div>
              <ReviewClozeCard
                wordArabic={currentArabic ?? currentWord.word_arabic}
                wordEnglish={currentEnglish!}
                sentenceText={clozeSentenceText!}
                sentenceArabic={clozeSentenceArabic}
                // sentence_audio_url is Arabic-era audio of the Arabic
                // sentence — wrong language for an English cloze, so always
                // synthesise until English sentence audio exists.
                sentenceAudioUrl={null}
                distractors={distractorPool}
              />
              {clozeFromTranscript && transcriptCloze && (
                <p className="mt-2 text-center text-[11px] text-muted-foreground">
                  {transcriptCloze.origin === "upload" ? "من تفريغك الصوتي" : "من فيديو شاهدته"} ·{" "}
                  <span className="font-english" dir="ltr">{transcriptCloze.sourceTitle}</span>
                </p>
              )}
            </div>
          ) : (
          <div className="rounded-3xl bg-card p-8 text-center shadow-soft">
            {/* Image if available */}
            {currentWord.image_url && (
              <div className="mb-4 rounded-lg overflow-hidden bg-muted aspect-[4/3] flex items-center justify-center">
                <img
                  src={currentWord.image_url}
                  alt=""
                  className="w-full h-full object-contain"
                />
              </div>
            )}
            {/* Generate image button */}
            <div className="mb-6 flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setImageDialogOpen(true)}
                className="gap-1.5 text-muted-foreground"
              >
                <Sparkles className="h-4 w-4" />
                {currentWord.image_url ? "أعد توليد الصورة" : "ولّد صورة"}
              </Button>
            </div>

            {/* Prompt area */}
            {isProduction ? (
              <>
                {!showAnswer ? (
                  <>
                    <p className="text-xs text-muted-foreground mb-2">
                      قلها بالإنجليزية
                    </p>
                    <p
                      className="font-naskh text-[30px] leading-[46px] text-foreground mb-6"
                    >
                      {currentWord.word_arabic}
                    </p>
                  </>
                ) : (
                  <>
                    <p dir="ltr" className="font-heading text-[42px] leading-[54px] text-foreground mb-1 animate-in fade-in duration-200">
                      {currentWord.word_english}
                    </p>
                    {/* transliteration carries phonetic_ar — the English word
                        written in Arabic letters, a reading aid for the answer. */}
                    {currentWord.transliteration && (
                      <p className="text-sm text-muted-foreground mb-5">{currentWord.transliteration}</p>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <p dir="ltr" className="font-heading text-[42px] leading-[54px] text-foreground mb-1">
                  {currentWord.word_english}
                </p>
                {currentWord.transliteration && (
                  <p className="text-sm text-muted-foreground mb-5">{currentWord.transliteration}</p>
                )}
              </>
            )}

            {/* Ask AI about this word */}
            {(!isProduction || showAnswer) && currentArabic && (
              <div className="flex justify-center mb-4 -mt-2">
                <AskAISentence
                  arabic={currentArabic}
                  english={currentWord.word_english}
                  variant="chip"
                />
              </div>
            )}


            {/* Audio buttons */}
            <div className="flex items-center justify-center gap-2 flex-wrap mb-8">
              <Button
                variant="default"
                size="sm"
                onClick={() => effectiveWordAudio && playAudio(effectiveWordAudio)}
                disabled={!effectiveWordAudio || wordTtsLoading}
                className="gap-1.5"
              >
                {wordTtsLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {isProduction && !showAnswer ? "اسمعها" : "تشغيل"}
              </Button>
              {currentWord.sentence_audio_url && (showAnswer || !isProduction) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => playAudio(currentWord.sentence_audio_url!)}
                  className="gap-1.5"
                >
                  <Volume2 className="h-4 w-4" />
                  الجملة
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => generateJingle(currentWord)}
                disabled={jingleLoading}
                className="gap-1.5"
              >
                {jingleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : currentWord.jingle_audio_url ? <Play className="h-4 w-4" /> : <Music className="h-4 w-4" />}
                {jingleLoading ? "جارٍ الإنشاء..." : currentWord.jingle_audio_url ? "شغّل الأنشودة" : "ولّد أنشودة"}
              </Button>

              {currentWord.jingle_audio_url && !jingleLoading && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => generateJingle(currentWord, true)}
                  title="أعد توليد الأنشودة"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              )}
            </div>

            {currentWord.jingle_audio_url && currentWord.jingle_lyrics && (
              <div className="mb-4">
                {showLyrics ? (
                  <div className="rounded-2xl bg-muted p-3 text-left animate-in fade-in duration-200 max-w-md mx-auto">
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
                      className="text-sm leading-relaxed space-y-1"
                      dir="rtl"
                    >
                      {currentWord.jingle_lyrics.split(/\r?\n/).map((line, i) => (
                        line.trim() ? (
                          <TappableArabicText
                            key={i}
                            text={line}
                            source="jingle-lyrics"
                            sentenceContext={{ arabic: currentWord.sentence_text || undefined, english: currentWord.sentence_english || undefined }}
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


            {/* Pronunciation practice — score the English target word */}
            {(showAnswer || !isProduction) && (
              <div className="mb-6">
                <PronunciationButton word={currentWord.word_english} gloss={currentWord.word_arabic} />
              </div>
            )}

            {/* Reveal */}
            {isProduction ? (
              !showAnswer && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowAnswer(true);
                    if (effectiveWordAudio) playAudio(effectiveWordAudio);
                  }}
                  className="gap-1.5 text-muted-foreground"
                >
                  <Eye className="h-4 w-4" />
                  أظهر الإنجليزية
                </Button>
              )
            ) : (
              <>
                {showAnswer && (
                  <div className="animate-in fade-in duration-200 mb-4">
                    <p
                      className="text-xl text-muted-foreground"
                    >
                      {currentWord.word_arabic}
                    </p>
                  </div>
                )}
                {!showAnswer && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAnswer(true)}
                    className="gap-1.5 text-muted-foreground"
                  >
                    <Eye className="h-4 w-4" />
                    أظهر المعنى
                  </Button>
                )}
              </>
            )}

            {/* Original sentence context (where the word was first saved) */}
            {currentWord.sentence_text && (showAnswer || !isProduction) && (
              <div className="mt-6 max-w-md mx-auto">
                {!showContext ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowContext(true)}
                    className="gap-1.5 text-muted-foreground"
                  >
                    <Quote className="h-4 w-4" />
                    أظهر الجملة الأصلية
                  </Button>
                ) : (
                  <div className="text-left bg-muted/40 border-l-2 border-primary/40 rounded-r p-3 animate-in fade-in duration-200">
                    <p className="text-xs text-muted-foreground mb-1">
                      السياق الأصلي
                    </p>
                    <p
                      className="text-base text-foreground/90 font-arabic leading-relaxed"
                      dir="rtl"
                    >
                      {currentWord.sentence_text}
                    </p>
                    {currentWord.sentence_english && (
                      <p className="text-xs text-muted-foreground mt-1.5 italic">
                        {currentWord.sentence_english}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {showAnswer && (
            <SiblingWordsPanel
              root={currentWord.word_family}
              currentWordId={currentWord.id}
              // The card's dialect, not the app's: in a mixed session the deck
              // spans all three, and the active one is right for at most one.
              dialect={currentWord.dialect}
              onPlayAudio={playAudio}
              onOpenFamily={setFamilyKey}
            />
          )}

          {leechTrackingEnabled && currentWord.is_leech && (
            <LeechHelperPanel
              kind="word"
              rowId={currentWord.id}
              arabic={currentWord.word_arabic}
              english={currentWord.word_english}
              dialect={activeDialect}
              mnemonic={currentWord.mnemonic}
              invalidateKeys={[["user-vocabulary-due-words"]]}
            />
          )}
        </div>

        {/* Self-rating always visible */}
        <div className="mt-10">
          <RatingButtons
            onRate={handleRate}
            stability={currentWord.ease_factor}
            difficulty={currentWord.difficulty ?? 5.0}
            intervalDays={currentWord.interval_days}
            repetitions={currentWord.repetitions}
            elapsedDays={elapsedDaysSince(currentWord.last_reviewed_at)}
            schedule={scheduleFor(currentWord.id)}
            disabled={rateSavedWord.isPending}
          />
          <div className="mt-4 flex justify-center gap-2 flex-wrap">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPracticeOpen(true)}
              className="gap-1.5 text-muted-foreground"
              title="تدرّب على استخدام الكلمة في جملة"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span className="text-xs font-medium">تدرّب في جملة</span>
            </Button>
            {lastAction && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleUndo()}
                disabled={undoing || rateSavedWord.isPaused}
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

      <GenerateImageDialog
        word={currentWord}
        open={imageDialogOpen}
        onOpenChange={setImageDialogOpen}
        onImageSaved={async (wordId, imageUrl) => {
          await updateImage.mutateAsync({ wordId, imageUrl });
        }}
      />

      <SentencePracticeSheet
        open={practiceOpen}
        onOpenChange={setPracticeOpen}
        targetArabic={currentWord.word_arabic}
        targetEnglish={currentWord.word_english}
      />

      <RootFamilySheet
        familyKey={familyKey}
        onOpenChange={(open) => !open && setFamilyKey(null)}
        onPlayAudio={playAudio}
      />
      </SessionFrame>
    </AppShell>
  );
};

export default MyWordsReview;
