import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Volume2 } from "lucide-react";
import { HeadWord } from "@/components/review/HeadWord";
import { ReviewCard } from "@/components/review/ReviewCard";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { useDialect } from "@/contexts/DialectContext";
import { cn } from "@/lib/utils";

interface Props {
  wordArabic: string;
  wordEnglish: string;
  /** Recorded audio, when the word has any. TTS fills in otherwise. */
  audioUrl?: string | null;
  /**
   * The word's own dialect. Needed because /review has a "Mix All" mode that
   * serves cards from every dialect — falling back to the ambient active
   * dialect would synthesise an Egyptian word with a Gulf voice.
   */
  dialect?: string | null;
  /** Revealed state is owned by the review page so rating can gate on it. */
  showAnswer: boolean;
  /**
   * Called once with the synthesised blob the first time TTS runs, so the
   * caller can persist it and skip the synthesis on later reviews.
   */
  onAudioGenerated?: (blob: Blob) => Promise<void> | void;
  /** The other end of the card's top line. */
  detail?: ReactNode;
  /** A tap on the card turns it. */
  onReveal?: () => void;
  /** Under the answer: the picture, the word family. */
  answerExtra?: ReactNode;
}

/**
 * Listening-recall card: hear the English word, recall what it means.
 *
 * Recognising a written word tells you very little about whether you'd catch
 * it in speech — and catching spoken English is the whole point. The text is
 * deliberately hidden until the learner reveals, so the only route to the
 * answer is the audio.
 */
export const ReviewAudioCard = ({
  wordArabic,
  wordEnglish,
  audioUrl,
  dialect,
  showAnswer,
  onAudioGenerated,
  detail,
  onReveal,
  answerExtra,
}: Props) => {
  const { activeDialect } = useDialect();
  const voiceDialect = dialect ?? activeDialect;
  const [hasPlayed, setHasPlayed] = useState(false);
  const autoPlayedFor = useRef<string | null>(null);

  const { ttsUrl, isLoading, regenerate } = useAzureTTS({
    text: wordEnglish,
    skip: Boolean(audioUrl),
    // The audio is the English target word — dialect voice routing is for
    // Arabic scaffold audio only, so pin an English voice instead.
    voice: "en-US-JennyNeural",
    persist: onAudioGenerated,
  });
  const { isPlaying, play } = useAudioPlayer();

  const playableUrl = audioUrl || ttsUrl;

  const playWord = useCallback(() => {
    if (!playableUrl) return;
    setHasPlayed(true);
    play(playableUrl);
  }, [playableUrl, play]);

  // Play once automatically when the card's audio becomes available — the card
  // is unanswerable in silence. Guarded so a re-render never replays mid-listen.
  //
  // The key includes the dialect, not just the word: in Mix All the queue spans
  // dialects, so the same word can appear twice with different audio. Keying
  // on the word alone would leave the second card silent.
  const autoPlayKey = `${wordEnglish} ${voiceDialect}`;
  useEffect(() => {
    if (!playableUrl) return;
    if (autoPlayedFor.current === autoPlayKey) return;
    autoPlayedFor.current = autoPlayKey;
    setHasPlayed(true);
    play(playableUrl);
  }, [playableUrl, autoPlayKey, play]);

  return (
    <ReviewCard
      label="استمع"
      detail={detail}
      onReveal={showAnswer ? undefined : onReveal}
      answer={
        showAnswer && (
          <>
            <HeadWord as="p" size="sm" text={wordArabic} />
            {answerExtra}
          </>
        )
      }
    >
      {showAnswer && <HeadWord as="p" size="md" text={wordEnglish} />}
      <button
        type="button"
        onClick={(event) => {
          // The card behind it turns on a tap; playing again must not.
          event.stopPropagation();
          playWord();
        }}
        disabled={!playableUrl}
        aria-label="أعد تشغيل الكلمة"
        className={cn(
          "grid place-items-center rounded-full bg-primary text-primary-foreground transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-95 disabled:bg-muted disabled:text-muted-foreground",
          showAnswer ? "h-14 w-14" : "h-28 w-28",
          isPlaying && "ring-4 ring-primary/30",
        )}
      >
        {isLoading ? (
          <Loader2 className={cn("animate-spin", showAnswer ? "h-6 w-6" : "h-10 w-10")} />
        ) : (
          <Volume2 className={showAnswer ? "h-6 w-6" : "h-10 w-10"} />
        )}
      </button>

      {(!showAnswer || !playableUrl) && (
        <p className="text-sm text-muted-foreground">
          {isLoading
            ? "جارٍ تجهيز الصوت…"
            : playableUrl
            ? hasPlayed
              ? "ماذا تعني؟"
              : "المس للاستماع"
            : "لا يتوفر صوت لهذه الكلمة"}
        </p>
      )}

      {/* Without a recorded clip and without TTS there is nothing to hear, so
          offer a retry rather than stranding the learner on a silent card. */}
      {!playableUrl && !isLoading && !audioUrl && (
        <Button
          variant="outline"
          className="h-11"
          onClick={(event) => {
            event.stopPropagation();
            regenerate();
          }}
        >
          أعد المحاولة
        </Button>
      )}
    </ReviewCard>
  );
};
