import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Eye, Image as ImageIcon, Loader2, Volume2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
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
        "p-2 rounded-full border transition-colors shrink-0",
        playable
          ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
          : "bg-muted text-muted-foreground border-border opacity-50 cursor-not-allowed",
        active && "bg-primary text-primary-foreground border-primary",
      )}
    >
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />}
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

  const title = format === "picture-choice" ? "اختر الصورة المناسبة" : "اختر الكلمة الإنجليزية";
  const TitleIcon = format === "picture-choice" ? ImageIcon : Volume2;

  return (
    <div className="rounded-2xl bg-card border border-border p-8 text-center">
      <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground mb-6">
        <TitleIcon className="h-3.5 w-3.5" />
        {title}
      </div>

      {format === "picture-choice" && (
        <div className="flex items-center justify-center gap-3 mb-6">
          <p dir="ltr" className="font-english text-4xl font-bold text-foreground break-words">
            {prompt.english}
          </p>
          <button
            type="button"
            onClick={() => promptAudio && play(promptAudio)}
            disabled={!promptAudio}
            aria-label="شغّل الكلمة بالإنجليزية"
            className={cn(
              "flex-shrink-0 p-3 rounded-full border transition-all duration-200",
              promptAudio
                ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                : "bg-muted text-muted-foreground border-border opacity-50 cursor-not-allowed",
              isPlaying && "bg-primary text-primary-foreground border-primary",
            )}
          >
            {promptLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>
      )}

      {format === "word-choice" &&
        (prompt.imageUrl ? (
          <div className="mb-6 rounded-lg overflow-hidden bg-muted aspect-[4/3] flex items-center justify-center">
            <img src={prompt.imageUrl} alt="" className="w-full h-full object-contain" />
          </div>
        ) : (
          <p className="text-3xl font-bold text-foreground mb-6 break-words max-w-full">{prompt.arabic}</p>
        ))}

      {format === "picture-choice" ? (
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="اختر الصورة">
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
                  "relative rounded-xl overflow-hidden aspect-square border-2 transition-all duration-200",
                  !answered && "border-border hover:border-primary/40 hover:scale-[1.02] active:scale-[0.98]",
                  answered && isAnswer && "border-success bg-success/10",
                  answered && isPicked && !isAnswer && "border-destructive bg-destructive/10",
                  answered && !isAnswer && !isPicked && "opacity-50 border-border",
                )}
              >
                {option.imageUrl ? (
                  <img src={option.imageUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-muted flex items-center justify-center text-sm text-muted-foreground">
                    {option.arabic ?? ""}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="اختر الكلمة">
          {options.map((option) => {
            const isPicked = selected === option.key;
            const isAnswer = option.key === answerKey;
            const label = option.english ?? "";
            return (
              <div
                key={option.key}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border-2 border-border bg-card px-3 py-2.5 transition-all",
                  !answered && "hover:border-primary/40 hover:bg-primary/5",
                  answered && isAnswer && "border-success bg-success/10",
                  answered && isPicked && !isAnswer && "border-destructive bg-destructive/10",
                  answered && !isAnswer && !isPicked && "opacity-50",
                )}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={isPicked}
                  onClick={() => choose(option.key)}
                  disabled={answered}
                  className="flex-1 flex items-center justify-center gap-2 min-h-[40px] text-left"
                >
                  {answered && isAnswer && <CheckCircle2 className="h-4 w-4 text-success shrink-0" />}
                  {answered && isPicked && !isAnswer && <XCircle className="h-4 w-4 text-destructive shrink-0" />}
                  <span dir="ltr" className="font-english text-lg font-semibold text-foreground">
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
      )}

      {format === "word-choice" && prompt.imageUrl && prompt.arabic && (
        <div className="mt-4">
          {hintOpen ? (
            <p className="text-sm font-medium text-muted-foreground">{prompt.arabic}</p>
          ) : (
            <Button variant="ghost" size="sm" onClick={openHint} className="gap-1.5 text-muted-foreground">
              <Eye className="h-4 w-4" />
              أظهر المعنى
            </Button>
          )}
        </div>
      )}

      {answered && (
        <div
          role="status"
          className={cn(
            "mt-4 p-3 rounded-xl text-center text-sm font-semibold animate-in fade-in zoom-in-95 duration-300",
            correct ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
          )}
        >
          {correct
            ? "إجابة صحيحة!"
            : `الإجابة الصحيحة: «${answer?.english ?? prompt.english ?? ""}» (${answer?.arabic ?? prompt.arabic ?? ""})`}
        </div>
      )}

      {answered && (prompt.arabic || answer?.arabic) && (prompt.english || answer?.english) && (
        <div className="mt-3 flex justify-center">
          <AskAISentence
            arabic={answer?.arabic ?? prompt.arabic ?? ""}
            english={answer?.english ?? prompt.english ?? ""}
            variant="chip"
          />
        </div>
      )}
    </div>
  );
};
