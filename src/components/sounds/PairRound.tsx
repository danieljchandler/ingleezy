import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Volume2, X } from "lucide-react";
import { SessionFrame } from "@/components/session/SessionFrame";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { buildRound, practisedSeconds, type Contrast, type PerceptionItem, type RoundResult } from "@/lib/perceptionPairs";
import { cn } from "@/lib/utils";
import { sayWord, stopWord } from "@/lib/wordVoice";

interface PairRoundProps {
  contrast: Contrast;
  onExit: () => void;
  onDone: (result: RoundResult, missed: PerceptionItem[]) => void;
}

const AI_CONTEXT = {
  kind: "page" as const,
  title: "Sound pairs",
  summary: "Ear training: the learner hears one English word and says which word of a minimal pair it was.",
  content: "",
};

/** Hear a word, say which of two it was. After answering, either word can be played again. */
export function PairRound({ contrast, onExit, onDone }: PairRoundProps) {
  const [items] = useState(() => buildRound(contrast));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<0 | 1 | null>(null);
  const [missed, setMissed] = useState<PerceptionItem[]>([]);
  const [sound, setSound] = useState<"loading" | "heard" | "failed">("loading");
  const startedAt = useRef(Date.now());
  const item = items[index];
  const answered = picked !== null;
  usePageAiContext(AI_CONTEXT);

  const listen = useCallback(async () => {
    setSound((s) => (s === "heard" ? s : "loading"));
    try {
      await sayWord(item.pair[item.answer], item.voice);
      setSound("heard");
    } catch (err) {
      console.error(err);
      setSound("failed");
    }
  }, [item]);

  useEffect(() => {
    void listen();
    return stopWord;
  }, [listen]);

  const next = () => {
    if (index + 1 < items.length) {
      setIndex(index + 1);
      setPicked(null);
      setSound("loading");
      return;
    }
    onDone(
      {
        contrastId: contrast.id,
        attempts: items.length,
        correct: items.length - missed.length,
        seconds: practisedSeconds(Date.now() - startedAt.current, items.length),
      },
      missed,
    );
  };

  const choose = (option: 0 | 1) => {
    if (answered) {
      // Hearing the two side by side is where the difference is learned.
      void sayWord(item.pair[option], item.voice).catch(() => setSound("failed"));
      return;
    }
    setPicked(option);
    if (option !== item.answer) setMissed((list) => [...list, item]);
  };

  return (
    <SessionFrame
      onExit={onExit}
      position={index + (answered ? 1 : 0)}
      total={items.length}
      meta={`${index + 1} من ${items.length}`}
      action={
        <Button size="lg" className="w-full" disabled={!answered} onClick={next}>
          {index + 1 < items.length ? "التالي" : "النتيجة"}
        </Button>
      }
    >
      <div className="mx-auto w-full max-w-xl text-center">
        <h1 className="text-title font-semibold">أي كلمة سمعت؟</h1>
        <button
          type="button"
          onClick={() => void listen()}
          disabled={sound === "loading"}
          className="mx-auto mt-6 flex h-24 w-24 items-center justify-center rounded-full bg-accent text-accent-foreground transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {sound === "loading" ? (
            <Loader2 className="h-9 w-9 animate-spin" aria-hidden />
          ) : (
            <Volume2 className="h-9 w-9" aria-hidden />
          )}
          <span className="sr-only">اسمعها مرة أخرى</span>
        </button>

        {sound === "failed" && (
          <p role="alert" className="mt-4 text-[15px] leading-7">
            لا يوجد صوت الآن. اضغط الزر لتحاول مرة أخرى.
          </p>
        )}

        <div dir="ltr" className="mt-8 grid grid-cols-2 gap-3">
          {item.pair.map((word, i) => {
            const right = answered && i === item.answer;
            const wrong = i === picked && i !== item.answer;
            return (
              <button
                key={word}
                type="button"
                lang="en"
                disabled={!answered && sound !== "heard"}
                aria-pressed={i === picked}
                onClick={() => choose(i as 0 | 1)}
                className={cn(
                  "relative flex min-h-28 flex-col items-center justify-center gap-2 rounded-[28px] border-2 border-border bg-card px-3 font-english text-3xl font-bold text-foreground",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground",
                  !answered && "transition-colors hover:border-foreground/40",
                  right && "border-success",
                  wrong && "border-destructive",
                )}
              >
                {word}
                {right && <Check className="absolute end-4 top-4 h-5 w-5 text-success-ink" aria-hidden />}
                {wrong && <X className="absolute end-4 top-4 h-5 w-5 text-destructive" aria-hidden />}
                {answered && <Volume2 className="h-4 w-4 text-muted-foreground" aria-hidden />}
              </button>
            );
          })}
        </div>

        <div role="status" className="mt-5 min-h-24 text-start">
          {answered && (
            <>
              <p className="text-lg font-semibold leading-8">
                {picked === item.answer ? "إجابة صحيحة" : `ليست هذه. سمعت ${item.pair[item.answer]}`}
              </p>
              <p className="text-[15px] leading-7 text-muted-foreground">{contrast.cue}</p>
              <p className="text-[13px] leading-6 text-muted-foreground">اضغط أي كلمة لتسمعها.</p>
            </>
          )}
        </div>
      </div>
    </SessionFrame>
  );
}
