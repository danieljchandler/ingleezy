import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, Headphones, Loader2, Quote, Volume2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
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

  return (
    <div className="rounded-2xl bg-card border border-border p-8 text-center">
      <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground mb-6">
        {format === "listen" ? (
          <>
            <Headphones className="h-3.5 w-3.5" />
            ماذا سمعت؟
          </>
        ) : (
          <>
            <BookOpen className="h-3.5 w-3.5" />
            ما معنى هذه الكلمة؟
          </>
        )}
      </div>

      {format === "listen" && !answered ? (
        <button
          type="button"
          onClick={() => playableUrl && play(playableUrl)}
          disabled={!playableUrl}
          aria-label="شغّل الكلمة مجدداً"
          className={cn(
            "mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full border-2 transition-all duration-200",
            playableUrl
              ? "border-primary/30 bg-primary/5 hover:bg-primary/10 active:scale-[0.98]"
              : "border-border bg-muted cursor-not-allowed",
            isPlaying && "border-primary bg-primary/10",
          )}
        >
          {isLoading ? (
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          ) : (
            <Volume2 className={cn("h-8 w-8", playableUrl ? "text-primary" : "text-muted-foreground")} />
          )}
        </button>
      ) : (
        <div className="flex items-center justify-center gap-3 mb-6">
          <p
            dir="ltr"
            className="font-english text-4xl font-bold text-foreground break-words"
          >
            {english}
          </p>
          <button
            type="button"
            onClick={() => playableUrl && play(playableUrl)}
            disabled={!playableUrl}
            aria-label="شغّل النطق بالإنجليزية"
            className={cn(
              "flex-shrink-0 p-3 rounded-full border transition-all duration-200",
              playableUrl
                ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                : "bg-muted text-muted-foreground border-border opacity-50 cursor-not-allowed",
              isPlaying && "bg-primary text-primary-foreground border-primary",
            )}
          >
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>
      )}

      {answered && transliteration && (
        <p className="text-sm text-muted-foreground italic -mt-3 mb-5">{transliteration}</p>
      )}

      <div className="grid grid-cols-2 gap-2 mb-2" role="radiogroup" aria-label="اختر المعنى">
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
                "rounded-xl border-2 border-border bg-card px-3 min-h-[56px] text-sm font-medium transition-all",
                "flex items-center justify-center gap-2",
                !answered && "hover:border-primary/40 hover:bg-primary/5 hover:-translate-y-0.5",
                answered && isAnswer && "border-success bg-success/10",
                answered && isPicked && !isAnswer && "border-destructive bg-destructive/10",
                answered && !isAnswer && !isPicked && "opacity-50",
              )}
            >
              {answered && isAnswer && <CheckCircle2 className="h-4 w-4 text-success shrink-0" />}
              {answered && isPicked && !isAnswer && <XCircle className="h-4 w-4 text-destructive shrink-0" />}
              <span className="text-foreground">{option}</span>
            </button>
          );
        })}
      </div>

      {answered && (
        <div
          role="status"
          className={cn(
            "mt-4 p-3 rounded-xl text-center text-sm font-semibold animate-in fade-in zoom-in-95 duration-300",
            correct ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
          )}
        >
          {correct ? "إجابة صحيحة!" : `«${english}» تعني «${arabic}»`}
        </div>
      )}

      {context?.english && !bare && (
        <div className="mt-4">
          {hintOpen ? (
            <div className="rounded-lg bg-muted/40 border border-border p-3 animate-in fade-in duration-200">
              <p className="text-[10px] font-semibold tracking-wide text-muted-foreground mb-1">
                جملة المثال
              </p>
              <p dir="ltr" className="font-english text-lg leading-relaxed text-foreground">
                {context.english}
              </p>
              {answered && context.arabic && (
                <p className="text-sm text-muted-foreground mt-1">{context.arabic}</p>
              )}
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={openHint} className="gap-1.5 text-muted-foreground">
              <Quote className="h-4 w-4" />
              أظهر الجملة
            </Button>
          )}
        </div>
      )}

      {answered && !bare && (
        <div className="mt-3 flex justify-center">
          <AskAISentence arabic={arabic} english={english} variant="chip" />
        </div>
      )}
    </div>
  );
};
