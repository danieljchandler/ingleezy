import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Eye, Loader2, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeadWord } from "@/components/review/HeadWord";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { quizOptionClass } from "@/components/review/quizOption";
import { CardPicture, ReviewCard } from "@/components/review/ReviewCard";
import { ReviewStage } from "@/components/review/ReviewStage";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { cn } from "@/lib/utils";

/** One option on a picture or word choice question. */
export interface QuizOption {
  key: string;
  arabic?: string | null;
  english?: string | null;
  transliteration?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
}

export interface QuizOptionsPrompt {
  arabic?: string | null;
  english?: string | null;
  transliteration?: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
}

interface QuizOptionsCardProps {
  id: string;
  /**
   * `picture-choice`: English word, seen and heard -> 4 pictures.
   * `word-choice`: picture (or Arabic meaning) -> 4 English words with audio.
   */
  format: "picture-choice" | "word-choice";
  prompt: QuizOptionsPrompt;
  options: QuizOption[];
  answerKey: string;
  /** The other end of the card's top line: the quiz step. */
  detail?: ReactNode;
  /** The bottom bar: "continue", once answered. */
  action?: ReactNode;
  onAnswer: (answer: { correct: boolean; hintUsed: boolean }) => void;
}

const OptionAudioButton = ({
  text,
  audioUrl,
  playingKey,
  optionKey,
  onPlay,
}: {
  text: string;
  audioUrl?: string | null;
  playingKey: string | null;
  optionKey: string;
  onPlay: (key: string, url: string) => void;
}) => {
  const { ttsUrl, isLoading } = useAzureTTS({
    text,
    skip: !text || Boolean(audioUrl),
    voice: "en-US-JennyNeural",
  });
  const playable = audioUrl || ttsUrl;
  const active = playingKey === optionKey;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (playable) onPlay(optionKey, playable);
      }}
      disabled={!playable}
      aria-label={`استمع إلى ${text}`}
      className={cn(
        "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current disabled:opacity-40",
        active && "bg-foreground/10",
      )}
    >
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Volume2 className="h-5 w-5" />}
    </button>
  );
};

/**
 * Multi-option visual or word-matching quiz steps (`picture-choice` and `word-choice`).
 */
export const QuizOptionsCard = ({
  id,
  format,
  prompt,
  options,
  answerKey,
  detail,
  action,
  onAnswer,
}: QuizOptionsCardProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [playingOptionKey, setPlayingOptionKey] = useState<string | null>(null);
  const hintUsedRef = useRef(false);

  useEffect(() => {
    setSelected(null);
    setHintOpen(false);
    setPlayingOptionKey(null);
    hintUsedRef.current = false;
  }, [id]);

  const answered = selected != null;
  const answer = useMemo(() => options.find((o) => o.key === answerKey), [options, answerKey]);
  const correct = selected === answerKey;

  const promptText = prompt.english ?? "";
  const { ttsUrl: promptTts, isLoading: promptLoading } = useAzureTTS({
    text: promptText,
    skip: !promptText || Boolean(prompt.audioUrl) || format === "word-choice",
    voice: "en-US-JennyNeural",
  });
  const promptAudio = prompt.audioUrl || promptTts;
  const { isPlaying, play } = useAudioPlayer();

  const autoPlayedFor = useRef<string | null>(null);
  useEffect(() => {
    if (format !== "picture-choice" || !promptAudio) return;
    if (autoPlayedFor.current === id) return;
    autoPlayedFor.current = id;
    play(promptAudio);
  }, [format, promptAudio, id, play]);

  const { ttsUrl: answerTts } = useAzureTTS({
    text: answer?.english ?? "",
    skip: !answered || !answer?.english || Boolean(answer?.audioUrl) || format === "picture-choice",
    voice: "en-US-JennyNeural",
  });
  const answerAudio = answer?.audioUrl || answerTts;

  useEffect(() => {
    if (answered && format === "word-choice" && answerAudio) {
      play(answerAudio);
    }
  }, [answered, format, answerAudio, play]);

  const choose = (key: string) => {
    if (answered) return;
    setSelected(key);
    onAnswer({ correct: key === answerKey, hintUsed: hintUsedRef.current });
  };

  const openHint = () => {
    if (!answered) hintUsedRef.current = true;
    setHintOpen(true);
  };

  const mark = (isAnswer: boolean, isPicked: boolean) =>
    !answered ? null : isAnswer ? (
      <Check className="h-5 w-5 shrink-0" aria-hidden />
    ) : isPicked ? (
      <X className="h-5 w-5 shrink-0" aria-hidden />
    ) : null;

  return (
    <ReviewStage
      card={
        <ReviewCard label={format === "picture-choice" ? "اختر الصورة المناسبة" : "اختر الكلمة الإنجليزية"} detail={detail}>
          {format === "picture-choice" ? (
            <>
              <HeadWord as="p" text={prompt.english ?? ""} />
              <button
                type="button"
                onClick={() => promptAudio && play(promptAudio)}
                disabled={!promptAudio}
                aria-label="شغّل الكلمة بالإنجليزية"
                className={cn(
                  "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-foreground transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
                  isPlaying && "bg-primary text-primary-foreground",
                )}
              >
                {promptLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Volume2 className="h-5 w-5" />}
              </button>
            </>
          ) : prompt.imageUrl ? (
            <>
              <CardPicture src={prompt.imageUrl} />
              {prompt.arabic &&
                (hintOpen ? (
                  <p data-no-translate className="text-lg font-medium text-foreground">
                    {prompt.arabic}
                  </p>
                ) : (
                  <Button variant="ghost" onClick={openHint} className="h-11 gap-1.5 text-muted-foreground">
                    <Eye className="h-4 w-4" />
                    أظهر المعنى
                  </Button>
                ))}
            </>
          ) : (
            <HeadWord as="p" text={prompt.arabic ?? ""} />
          )}
        </ReviewCard>
      }
      tools={
        format === "picture-choice" ? (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="اختر الصورة">
            {options.map((option) => {
              const isPicked = selected === option.key;
              const isAnswer = option.key === answerKey;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={isPicked}
                  aria-label={option.arabic ?? option.english ?? "صورة"}
                  onClick={() => choose(option.key)}
                  disabled={answered}
                  className={cn(
                    "relative aspect-[4/3] overflow-hidden lg:aspect-square",
                    quizOptionClass({ answered, isAnswer, isPicked }),
                    // The picture covers the fill, so the verdict is a frame round it.
                    answered && (isAnswer || isPicked) && "p-1.5",
                  )}
                >
                  {option.imageUrl ? (
                    <img src={option.imageUrl} alt="" className="h-full w-full rounded-xl object-cover" />
                  ) : (
                    <span data-no-translate className="grid h-full w-full place-items-center text-sm">
                      {option.arabic ?? ""}
                    </span>
                  )}
                  {answered && (isAnswer || isPicked) && (
                    <span
                      className={cn(
                        "absolute end-3 top-3 grid h-8 w-8 place-items-center rounded-full",
                        isAnswer ? "bg-success text-success-foreground" : "bg-destructive text-destructive-foreground",
                      )}
                    >
                      {mark(isAnswer, isPicked)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid gap-2" role="radiogroup" aria-label="اختر الكلمة">
            {options.map((option) => {
              const isPicked = selected === option.key;
              const isAnswer = option.key === answerKey;
              const label = option.english ?? "";
              return (
                <div
                  key={option.key}
                  className={cn("flex items-center pe-2", quizOptionClass({ answered, isAnswer, isPicked }))}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isPicked}
                    onClick={() => choose(option.key)}
                    disabled={answered}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-2xl px-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {mark(isAnswer, isPicked)}
                    <span dir="ltr" lang="en" className="min-w-0 break-words font-english text-xl font-bold">
                      {label}
                    </span>
                  </button>
                  <OptionAudioButton
                    text={label}
                    audioUrl={option.audioUrl}
                    optionKey={option.key}
                    playingKey={playingOptionKey}
                    onPlay={(key, url) => {
                      setPlayingOptionKey(key);
                      play(url);
                    }}
                  />
                </div>
              );
            })}
          </div>
        )
      }
      details={
        answered && (
          <>
            <QuizVerdict correct={correct}>
              {correct
                ? "إجابة صحيحة!"
                : `الإجابة الصحيحة: «${answer?.english ?? prompt.english ?? ""}» (${answer?.arabic ?? prompt.arabic ?? ""})`}
            </QuizVerdict>
            {(prompt.arabic || answer?.arabic) && (prompt.english || answer?.english) && (
              <div className="flex justify-center">
                <AskAISentence
                  arabic={answer?.arabic ?? prompt.arabic ?? ""}
                  english={answer?.english ?? prompt.english ?? ""}
                  variant="chip"
                  className="h-11 px-4"
                />
              </div>
            )}
          </>
        )
      }
      action={action}
    />
  );
};
