import { useMemo, useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { BandTile, WordRow } from "@/components/caption";
import { LoadError } from "@/components/discover/LoadError";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { PairRound } from "@/components/sounds/PairRound";
import { Button } from "@/components/ui/button";
import { usePerceptionProgress } from "@/hooks/usePerceptionProgress";
import { PAGE_HINTS } from "@/lib/pageHints";
import {
  CONTRASTS, MINUTES_PER_CONTRAST, nextContrast, statusOf,
  type Contrast, type ContrastStatus, type PerceptionItem, type RoundResult,
} from "@/lib/perceptionPairs";
import { sayWord } from "@/lib/wordVoice";

const statusLine = ({ minutes, accuracy, done, recheck }: ContrastStatus): string | null => {
  if (recheck) return "حان وقت التأكّد أن أذنك ما زالت تميّز";
  if (done) return null;
  if (accuracy === null) return null;
  return `${accuracy}% صحيح · ${minutes} من ${MINUTES_PER_CONTRAST} دقيقة`;
};

/** Sound pairs: which of two words was that? For the sounds an Arabic ear merges. */
const SoundPairs = () => {
  const progress = usePerceptionProgress();
  const [active, setActive] = useState<Contrast | null>(null);
  const [summary, setSummary] = useState<{ contrast: Contrast; result: RoundResult; missed: PerceptionItem[] } | null>(null);
  const [round, setRound] = useState(0);
  const now = useMemo(() => new Date(), []);

  const start = (contrast: Contrast) => {
    setSummary(null);
    setRound((n) => n + 1);
    setActive(contrast);
    window.scrollTo({ top: 0 });
  };

  if (active) {
    return (
      <AppShell compact>
        <PairRound
          key={round}
          contrast={active}
          onExit={() => setActive(null)}
          onDone={(result, missed) => {
            setSummary({ contrast: active, result, missed });
            setActive(null);
            window.scrollTo({ top: 0 });
            progress.recordRound(result).catch((err: unknown) => {
              console.error(err);
              toast.error("لم يُحفظ تقدّمك في هذه الجولة");
            });
          }}
        />
      </AppShell>
    );
  }

  const rows = progress.rows ?? {};
  const lead = nextContrast(rows, now);
  const finished = CONTRASTS.filter((c) => statusOf(rows[c.id], now).done).length;

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader
        section="استماع"
        meta={progress.rows && finished > 0 ? `${finished} من ${CONTRASTS.length}` : undefined}
        title="أزواج الأصوات"
        word="Pairs"
        hint={PAGE_HINTS["sound-pairs"]}
      />

      {summary ? (
        <section aria-labelledby="round-done" className="mx-auto max-w-2xl">
          <h2 id="round-done" className="font-heading text-title font-semibold">
            {`ميّزت ${summary.result.correct} من ${summary.result.attempts}`}
          </h2>
          <p className="mt-1 text-[15px] leading-7 text-muted-foreground">{summary.contrast.cue}</p>
          {summary.missed.length > 0 && (
            <>
              <h3 className="mt-6 text-subtitle font-semibold">اسمع هذه مرة أخرى</h3>
              <ul className="mt-2 border-t border-border">
                {summary.missed.map((item, i) => (
                  <li key={i} dir="ltr" className="flex flex-wrap gap-3 border-b border-border py-3">
                    {item.pair.map((word) => (
                      <Button
                        key={word}
                        variant="outline"
                        lang="en"
                        className="min-w-32 flex-1 font-english text-lg"
                        onClick={() => void sayWord(word, item.voice).catch(() => toast.error("تعذّر تشغيل الصوت"))}
                      >
                        <Volume2 className="h-4 w-4" aria-hidden />
                        {word}
                      </Button>
                    ))}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <Button size="lg" onClick={() => start(summary.contrast)}>
              جولة أخرى
            </Button>
            <Button size="lg" variant="outline" onClick={() => setSummary(null)}>
              كل الأزواج
            </Button>
          </div>
        </section>
      ) : progress.isLoading ? (
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">جارٍ التحميل…</span>
        </div>
      ) : progress.isError ? (
        <LoadError title="تعذّر تحميل تقدّمك" onRetry={() => void progress.refetch()} retrying={progress.isFetching} />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[2fr_3fr] lg:items-start">
          <div className="space-y-4 lg:sticky lg:top-6">
            {lead ? (
              <section aria-labelledby="next-pair">
                <h2 id="next-pair" className="mb-3 text-subtitle font-semibold">
                  التالي
                </h2>
                <BandTile
                  size="lead"
                  title={lead.title}
                  subtitle={statusLine(statusOf(rows[lead.id], now)) ?? "اسمع كلمة واختر أي كلمة سمعت"}
                  word={lead.pairs[0].join(" ")}
                  wordArabic={lead.pairs[0].join(" ")}
                  onClick={() => start(lead)}
                />
              </section>
            ) : (
              <p className="rounded-[28px] bg-card p-5 text-lg leading-8">أنهيت كل الأزواج. سنسألك عنها مرة أخرى بعد شهرين.</p>
            )}
            {!progress.signedIn && (
              <p className="text-[15px] leading-7 text-muted-foreground">
                تقدّمك محفوظ على هذا الجهاز فقط.{" "}
                <Link to="/auth" className="font-semibold text-foreground underline underline-offset-4">
                  سجّل الدخول
                </Link>{" "}
                لتحفظه في حسابك.
              </p>
            )}
          </div>
          <div className="border-t border-border">
            {CONTRASTS.map((c) => {
              const status = statusOf(rows[c.id], now);
              const pair = c.a.startsWith("th") ? c.pairs[0].join(" / ") : `${c.a} / ${c.b}`;
              return (
                <WordRow
                  key={c.id}
                  title={c.title}
                  subtitle={statusLine(status) ?? c.pairs.slice(1, 3).map((p) => p.join(" / ")).join("، ")}
                  word={pair}
                  wordArabic={pair}
                  done={status.done && !status.recheck}
                  onClick={() => start(c)}
                />
              );
            })}
          </div>
        </div>
      )}
    </AppShell>
  );
};

export default SoundPairs;
