import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Timer, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QuizItem } from "@/components/review/QuizCardFrame";
import { QuizChoiceCard } from "@/components/review/QuizChoiceCard";
import { ReviewClozeCard } from "@/components/review/ReviewClozeCard";
import { otherMeanings } from "@/lib/quizDistractors";
import { englishSentenceHasWord } from "@/lib/quizGrading";
import {
  LIGHTNING_MS,
  LIGHTNING_REVEAL_MS,
  LIGHTNING_SECONDS,
  answerLightning,
  canOfferLightning,
  currentLightningId,
  expireLightning,
  lightningOver,
  lightningRemainingMs,
  lightningResult,
  nextLightning,
  startLightning,
  type LightningState,
  type LightningWord,
} from "@/lib/quizLightningRound";
import { cn } from "@/lib/utils";

interface LightningRoundProps {
  words: ReadonlyArray<LightningWord<QuizItem>>;
  pool: ReadonlyArray<{ arabic: string; english: string }>;
}

const TICK_MS = 200;

/**
 * 60-second ungraded speed round over the words answered correctly in steps 1-4.
 */
export const LightningRound = ({ words, pool }: LightningRoundProps) => {
  const [round, setRound] = useState<{ n: number; state: LightningState } | null>(null);
  const [lastRight, setLastRight] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const questionRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLHeadingElement | null>(null);

  const byId = useMemo(() => new Map(words.map((word) => [word.id, word])), [words]);

  const everything = useMemo(
    () => [...pool, ...words.map((w) => ({ arabic: w.item.arabic, english: w.item.english }))],
    [pool, words],
  );
  const englishPool = useMemo(() => [...new Set(everything.map((p) => p.english))], [everything]);

  const running = round !== null && round.state.endedAt === null;

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setRound((r) => (r ? { ...r, state: expireLightning(r.state, t) } : r));
    }, TICK_MS);
    return () => clearInterval(tick);
  }, [running, round?.n]);

  const revealing = round?.state.revealing ?? false;
  const index = round?.state.index ?? 0;
  const over = round !== null && lightningOver(round.state);

  const roundNumber = round?.n ?? 0;
  useEffect(() => {
    if (roundNumber > 0 && !over) questionRef.current?.focus({ preventScroll: true });
  }, [roundNumber, index, over]);
  useEffect(() => {
    if (over) resultRef.current?.focus({ preventScroll: true });
  }, [over, roundNumber]);
  useEffect(() => {
    if (!revealing) return;
    const beat = setTimeout(
      () => setRound((r) => (r ? { ...r, state: nextLightning(r.state, Date.now()) } : r)),
      lastRight ? LIGHTNING_REVEAL_MS.right : LIGHTNING_REVEAL_MS.wrong,
    );
    return () => clearTimeout(beat);
  }, [revealing, index, lastRight]);

  if (!canOfferLightning(words)) return null;

  const start = () => {
    const t = Date.now();
    setNow(t);
    setRound((r) => ({
      n: (r?.n ?? 0) + 1,
      state: startLightning([...byId.keys()], `${r?.n ?? 0}`, t, r?.state.order ?? []),
    }));
    containerRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  const answer = (correct: boolean) => {
    setLastRight(correct);
    setRound((r) => (r ? { ...r, state: answerLightning(r.state, correct, Date.now()) } : r));
  };

  if (!round) {
    return (
      <div ref={containerRef} className="rounded-[28px] bg-primary p-5 text-start text-primary-foreground">
        <h2 className="text-xl font-semibold leading-8">جولة سريعة</h2>
        <p className="mb-4 text-sm leading-6 text-primary-foreground/80">
          {LIGHTNING_SECONDS} ثانية لاختبار سرعتك في {words.length} كلمات أجبت عنها بشكل صحيح — بدون تأثير على الجدول.
        </p>
        <Button variant="outline" onClick={start} className="h-12 gap-2 border-primary-foreground/40 bg-transparent px-6 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
          <Zap className="h-4 w-4" />
          ابدأ
        </Button>
      </div>
    );
  }

  const result = lightningResult(round.state);
  if (result) {
    return (
      <div ref={containerRef} className="rounded-[28px] bg-card p-5 text-center">
        <Zap className="h-6 w-6 text-foreground mx-auto mb-2" aria-hidden />
        <h2 ref={resultRef} tabIndex={-1} className="text-base font-semibold text-foreground outline-none">
          {result.cleared ? `أنجزت كل الكلمات في ${result.seconds} ث` : "انتهى الوقت!"}
        </h2>
        <p role="status" className="text-3xl font-bold text-foreground tabular-nums my-2" aria-label="نتيجة الجولة السريعة">
          {result.right} / {result.total}
        </p>
        <p className="text-sm text-muted-foreground mb-4">
          {result.right} إجابة صحيحة{result.cleared ? "" : ` من ${result.answered} سؤال`} · {result.seconds} ث
        </p>
        <Button variant="outline" onClick={start} className="h-12 gap-2 px-6">
          <RotateCcw className="h-4 w-4" />
          العب مجدداً
        </Button>
      </div>
    );
  }

  const id = currentLightningId(round.state);
  const word = id ? byId.get(id) : undefined;
  const remaining = lightningRemainingMs(round.state, now);
  const seconds = Math.ceil(remaining / 1000);
  const key = `${round.n}:${round.state.index}`;
  const sentence = word?.format === "cloze" ? word.item.sentence : null;
  const gap = sentence?.english && englishSentenceHasWord(sentence.english, word!.item.english) ? sentence : null;

  return (
    <div ref={containerRef} data-testid="lightning-round">
      <div className="flex items-center justify-between gap-3 mb-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
          <Timer className="h-4 w-4 text-primary" aria-hidden />
          <span role="timer" aria-live="off" aria-label={`${seconds} ثانية متبقية`}>
            {seconds} ث
          </span>
        </span>
        <span className="text-muted-foreground tabular-nums">
          {round.state.index + 1} / {round.state.order.length}
        </span>
        <span className="font-semibold text-foreground tabular-nums" aria-live="polite">
          {round.state.right} صحيحة
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-4" aria-hidden>
        <div
          className={cn("h-full bg-primary transition-[width] duration-200 ease-linear", seconds <= 10 && "bg-destructive")}
          style={{ width: `${(remaining / LIGHTNING_MS) * 100}%` }}
        />
      </div>

      <div
        ref={questionRef}
        tabIndex={-1}
        aria-label={`السؤال ${round.state.index + 1} من ${round.state.order.length}`}
        className="flex min-h-[26rem] flex-col outline-none"
      >
        {word && gap ? (
          <ReviewClozeCard
            key={key}
            seed={`lightning:${key}:${word.id}`}
            wordArabic={word.item.arabic}
            wordEnglish={word.item.english}
            sentenceText={gap.english}
            distractors={englishPool}
            bare
            onAnswered={answer}
          />
        ) : word ? (
          <QuizChoiceCard
            key={key}
            format={word.format === "listen" && word.item.audioUrl ? "listen" : "meaning"}
            id={`lightning:${key}:${word.id}`}
            english={word.item.english}
            arabic={word.item.arabic}
            transliteration={word.item.transliteration}
            audioUrl={word.item.audioUrl}
            pool={otherMeanings(everything, word.item)}
            bare
            onAnswer={({ correct }) => answer(correct)}
          />
        ) : null}
      </div>
    </div>
  );
};
