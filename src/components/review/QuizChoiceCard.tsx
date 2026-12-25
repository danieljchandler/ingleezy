import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Loader2, Quote, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardSentence } from "@/components/review/CardSentence";
import { HeadWord } from "@/components/review/HeadWord";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { quizOptionClass } from "@/components/review/quizOption";
import { ReviewCard } from "@/components/review/ReviewCard";
import { ReviewStage } from "@/components/review/ReviewStage";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { buildChoices } from "@/lib/quizDistractors";
import { cn } from "@/lib/utils";

export interface QuizChoiceAnswer {
  correct: boolean;
  /** The learner opened the sentence before answering. */
  hintUsed: boolean;
}

interface QuizChoiceCardProps {
  /** `meaning` shows the English word with its audio; `listen` plays the English audio alone. */
  format: "meaning" | "listen";
  /** Seeds the option order so re-renders never shuffle options under a finger. */
  id: string;
  /** Target English word shown (in `meaning`) and spoken. */
  english: string;
  /** Arabic meaning — the right option. */
  arabic: string;
  transliteration?: string | null;
  audioUrl?: string | null;
  /** Arabic meanings of other cards, for the wrong options. */
  pool: string[];
  /** Optional English sentence context (with Arabic translation revealed after answer). */
  context?: { english?: string | null; arabic?: string | null } | null;
  /** Bare mode for the lightning round: no TTS synthesis, no hint, no AI tutor chip. */
  bare?: boolean;
  /** The other end of the card's top line: the quiz step. */
  detail?: ReactNode;
  /** The bottom bar: "continue", once answered. */
  action?: ReactNode;
  onAnswer: (answer: QuizChoiceAnswer) => void;
}

/**
 * Choice question about an English word's Arabic meaning (`meaning` or `listen`).
 */
export const QuizChoiceCard = ({
  format,
  id,
  english,
  arabic,
  transliteration,
  audioUrl,
  pool,
  context,
  bare = false,
  detail,
  action,
  onAnswer,
}: QuizChoiceCardProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const hintUsedRef = useRef(false);

  const { ttsUrl, isLoading } = useAzureTTS({
    text: english,
    skip: bare || Boolean(audioUrl),
    voice: "en-US-JennyNeural",
  });
  const { isPlaying, play } = useAudioPlayer();
  const playableUrl = audioUrl || ttsUrl;

  const options = useMemo(() => buildChoices(arabic, pool, id), [arabic, pool, id]);

  useEffect(() => {
    setSelected(null);
    setHintOpen(false);
    hintUsedRef.current = false;
  }, [id]);

  const autoPlayedFor = useRef<string | null>(null);
  useEffect(() => {
    if (format !== "listen" || !playableUrl) return;
    if (autoPlayedFor.current === id) return;
    autoPlayedFor.current = id;
    play(playableUrl);
  }, [format, playableUrl, id, play]);

  const answered = selected != null;
  const correct = selected === arabic;

  const choose = (option: string) => {
    if (answered) return;
    setSelected(option);
    onAnswer({ correct: option === arabic, hintUsed: hintUsedRef.current });
  };

  const openHint = () => {
    if (!answered) hintUsedRef.current = true;
    setHintOpen(true);
  };

  const hearButton = (big: boolean) => (
    <button
      type="button"
      onClick={() => playableUrl && play(playableUrl)}
      disabled={!playableUrl}
      aria-label={big ? "شغّل الكلمة مجدداً" : "شغّل النطق بالإنجليزية"}
      className={cn(
        "grid shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
        big ? "h-24 w-24 bg-primary text-primary-foreground" : "h-11 w-11 bg-muted text-foreground hover:bg-border",
        isPlaying && !big && "bg-primary text-primary-foreground",
      )}
    >
      {isLoading ? (
        <Loader2 className={cn("animate-spin", big ? "h-9 w-9" : "h-5 w-5")} />
      ) : (
        <Volume2 className={big ? "h-9 w-9" : "h-5 w-5"} />
      )}
    </button>
  );

  return (
    <ReviewStage
      card={
        <ReviewCard label={format === "listen" ? "ماذا سمعت؟" : "ما معنى هذه الكلمة؟"} detail={detail}>
          {format === "listen" && !answered ? (
            hearButton(true)
          ) : (
            <>
              <HeadWord as="p" text={english} />
              {answered && transliteration && (
                <p data-no-translate className="text-sm text-muted-foreground">
                  {transliteration}
                </p>
              )}
              {hearButton(false)}
            </>
          )}
          {context?.english &&
            !bare &&
            (hintOpen ? (
              <CardSentence english={context.english} arabic={answered ? context.arabic : null} word={english} />
            ) : (
              <Button variant="ghost" onClick={openHint} className="h-11 gap-1.5 text-muted-foreground">
                <Quote className="h-4 w-4" />
                أظهر الجملة
              </Button>
            ))}
        </ReviewCard>
      }
      tools={
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-1" role="radiogroup" aria-label="اختر المعنى">
          {options.map((option) => {
            const isPicked = selected === option;
            const isAnswer = option === arabic;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={isPicked}
                onClick={() => choose(option)}
                disabled={answered}
                className={cn(
                  "flex min-h-16 items-center justify-center gap-2 px-3 py-2 text-lg font-semibold leading-7",
                  // A short phone needs the row for the verdict and "continue".
                  answered && !isAnswer && !isPicked && "[@media(max-height:620px)]:hidden",
                  quizOptionClass({ answered, isAnswer, isPicked }),
                )}
              >
                {answered && isAnswer && <Check className="h-5 w-5 shrink-0" aria-hidden />}
                {answered && isPicked && !isAnswer && <X className="h-5 w-5 shrink-0" aria-hidden />}
                <span data-no-translate>{option}</span>
              </button>
            );
          })}
        </div>
      }
      details={
        answered && (
          <>
            <QuizVerdict correct={correct}>{correct ? "إجابة صحيحة!" : `«${english}» تعني «${arabic}»`}</QuizVerdict>
            {!bare && (
              <div className="flex justify-center">
                <AskAISentence arabic={arabic} english={english} variant="chip" className="h-11 px-4" />
              </div>
            )}
          </>
        )
      }
      action={action}
    />
  );
};
