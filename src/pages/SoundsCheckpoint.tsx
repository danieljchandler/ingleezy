import { useNavigate, useParams } from "react-router-dom";
import { useMemo, useState, useEffect } from "react";
import { ENGLISH_SOUNDS, CHECKPOINT_INDICES, type EnglishSound } from "@/data/englishSounds";
import { useSoundProgress, useCheckpointProgress } from "@/hooks/useSoundProgress";

import { AppShell } from "@/components/layout/AppShell";
import { PageCorner } from "@/components/shell/PageCorner";
import { SoundAudioButton } from "@/components/sounds/SoundAudioButton";
import { Button } from "@/components/ui/button";
import { tapFeedback, playSuccessChime } from "@/lib/tapFeedback";
import { Check, Loader2, X } from "lucide-react";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadError } from "@/components/discover/LoadError";
import { SessionFrame } from "@/components/session/SessionFrame";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const ROUND_COUNT = 8;

interface Round {
  sound: EnglishSound;
  spoken: string;
  options: string[];
}

/** Build one round: a word from `sound`'s own minimal pairs against three
 *  other sounds' words drawn from the same pool — "which word did you hear"
 *  over everything the checkpoint covers, not just this one sound's pair. */
function buildRound(sound: EnglishSound, pool: EnglishSound[]): Round {
  const shuffle = <T,>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);
  const pair = sound.minimalPairs[0];
  const spoken = Math.random() < 0.5 ? pair.target : pair.confuse;
  const others = shuffle(pool.filter((s) => s.code !== sound.code));
  const distractors: string[] = [];
  for (const s of others) {
    if (distractors.length >= 3) break;
    const word = s.minimalPairs[0].target;
    // Words are drawn from unrelated sounds' pairs, so a collision with the
    // spoken word (or an earlier distractor) is possible in principle — skip
    // rather than render two tiles with the same word and the same React key.
    if (word === spoken || distractors.includes(word)) continue;
    distractors.push(word);
  }
  return { sound, spoken, options: shuffle([spoken, ...distractors]) };
}

const SoundsCheckpoint = () => {
  const navigate = useNavigate();
  const { index } = useParams();
  const idx = Math.max(0, Math.min(CHECKPOINT_INDICES.length - 1, parseInt(index ?? "0", 10)));
  const { progress, isUnlocked, isLoading, isError, isFetching, refetch } = useSoundProgress();
  const { recordCheckpoint, checkpoints } = useCheckpointProgress();

  // Pool: all sounds covered by this checkpoint (and earlier ones).
  const pool = useMemo(() => {
    const end = CHECKPOINT_INDICES[idx];
    return ENGLISH_SOUNDS.slice(0, end + 1);
  }, [idx]);

  const eligible = pool.every((s) => progress[s.code]?.mastered_at);

  const rounds = useMemo(() => {
    const shuffle = <T,>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);
    const targets = shuffle(pool).slice(0, ROUND_COUNT);
    return targets.map((sound) => buildRound(sound, pool));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  const [roundIdx, setRoundIdx] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  // The best before this attempt: saving it overwrites the stored one.
  const [previous, setPrevious] = useState(0);

  useEffect(() => {
    setRoundIdx(0);
    setPicks([]);
    setFinalScore(null);
  }, [idx]);

  const choose = async (word: string) => {
    // The next round comes a moment later: a second tap must not answer it.
    if (picks.length > roundIdx) return;
    const newPicks = [...picks, word];
    setPicks(newPicks);
    if (roundIdx + 1 < rounds.length) {
      setTimeout(() => setRoundIdx((i) => i + 1), 600);
    } else {
      const correct = rounds.filter((r, i) => r.spoken === newPicks[i]).length;
      const score = Math.round((correct / rounds.length) * 100);
      setFinalScore(score);
      if (score >= 70) playSuccessChime();
      setPrevious(checkpoints[idx]?.score ?? 0);
      try {
        await recordCheckpoint({ index: idx, score });
      } catch (e) {
        console.error(e);
        toast.error("لم تُحفظ نتيجتك");
      }
    }
  };

  const again = () => {
    setRoundIdx(0);
    setPicks([]);
    setFinalScore(null);
  };

  if (isLoading) {
    return (
      <AppShell>
        <PageCorner />
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">جارٍ التحميل…</span>
        </div>
      </AppShell>
    );
  }

  if (isError) {
    return (
      <AppShell>
        <PageCorner />
        <LoadError title="تعذّر تحميل تقدّمك" onRetry={() => void refetch()} retrying={isFetching} />
      </AppShell>
    );
  }

  if (!isUnlocked(CHECKPOINT_INDICES[idx]) || !eligible) {
    return (
      <AppShell>
        <PageCorner />
        <EmptyState
          title="هذا الاختبار مقفل"
          body={`أتقن الأصوات من 1 إلى ${CHECKPOINT_INDICES[idx] + 1} أولاً.`}
          action={<Button onClick={() => navigate("/sounds")}>العودة إلى الخريطة</Button>}
        />
      </AppShell>
    );
  }

  if (finalScore !== null) {
    const missed = rounds.filter((r, i) => r.spoken !== picks[i]);
    return (
      <AppShell>
        <PageCorner />
        <div className="mx-auto max-w-xl">
          <section className="rounded-[28px] bg-accent p-5 text-accent-foreground">
            <h1 className="text-lg font-semibold leading-8">{`اختبار المجموعة ${idx + 1}`}</h1>
            <p dir="ltr" className="text-end font-display text-6xl font-bold tabular-nums">{finalScore}%</p>
            <p className="text-lg leading-8">
              {finalScore >= 90 ? "ممتاز." : finalScore >= 70 ? "أداء قوي." : "تدرّب على ما فاتك ثم حاول مرة أخرى."}
            </p>
            {finalScore > previous && previous > 0 && <p className="text-[15px] leading-7">{`أفضل من نتيجتك السابقة ${previous}%`}</p>}
          </section>

          {missed.length > 0 && (
            <section aria-labelledby="missed-sounds" className="mt-8">
              <h2 id="missed-sounds" className="text-subtitle font-semibold">
                اسمع هذه مرة أخرى
              </h2>
              <ul className="mt-2 border-t border-border">
                {missed.map((r) => (
                  <li key={r.sound.code} className="flex min-h-[68px] items-center gap-3 border-b border-border py-2">
                    <SoundAudioButton text={r.spoken} />
                    <span dir="ltr" lang="en" data-no-translate className="flex-1 text-end font-english text-xl font-semibold">
                      {r.spoken}
                    </span>
                    <Button variant="ghost" onClick={() => navigate(`/sounds/${r.sound.code}`)}>
                      تدرّب
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" onClick={() => navigate("/sounds")}>العودة إلى الخريطة</Button>
            <Button size="lg" variant="outline" onClick={again}>
              إعادة المحاولة
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  const round = rounds[roundIdx];
  const pick = picks[roundIdx];

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/sounds")}
        position={picks.length}
        total={rounds.length}
        meta={<bdi dir="ltr">{`${roundIdx + 1} / ${rounds.length}`}</bdi>}
      >
        <div className="mx-auto w-full max-w-xl text-center">
          <h1 className="text-title font-semibold">اختر الكلمة التي سمعتها</h1>
          <div className="mt-6 flex justify-center">
            <SoundAudioButton
              key={round.sound.code + round.spoken}
              text={round.spoken}
              size="lg"
              autoplay
              label="شغّل الكلمة"
              className="h-24 w-24 bg-accent text-accent-foreground"
            />
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3">
            {round.options.map((word) => {
              const right = !!pick && word === round.spoken;
              const wrong = word === pick && !right;
              return (
                <button
                  key={word}
                  type="button"
                  lang="en"
                  dir="ltr"
                  disabled={!!pick}
                  onClick={(e) => {
                    tapFeedback(e.currentTarget);
                    void choose(word);
                  }}
                  className={cn(
                    "relative flex min-h-24 items-center justify-center rounded-[28px] border-2 border-border bg-card px-3 font-english text-2xl font-bold transition-colors",
                    "hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    right && "border-success hover:border-success",
                    wrong && "border-destructive hover:border-destructive",
                  )}
                >
                  {word}
                  {right && <Check className="absolute end-3 top-3 h-5 w-5 text-success-ink" aria-hidden />}
                  {wrong && <X className="absolute end-3 top-3 h-5 w-5 text-destructive" aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>
      </SessionFrame>
    </AppShell>
  );
};

export default SoundsCheckpoint;
