import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { LoadError } from "@/components/discover/LoadError";
import { MistakeDrill } from "@/components/mistakes/MistakeDrill";
import { ChevronNext } from "@/components/shared/DirectionalIcon";
import { SpeakEnglish } from "@/components/shared/SpeakEnglish";
import { Button } from "@/components/ui/button";
import { useDialect } from "@/contexts/DialectContext";
import { useMistakes, useResolveMistake } from "@/hooks/useLearnerErrors";
import { useStartMistakeDrill } from "@/hooks/useMistakeDrill";
import { LearnerToolError } from "@/lib/learnerTools";
import { canDrill, describeMistake, labelForKind, labelForSource, sectionMistakes, type MistakeGroup } from "@/lib/mistakes";
import type { DrillCard } from "../../supabase/functions/_shared/mistakeDrillCore";

/**
 * The learner's own mistakes, under what went wrong: what they were aiming
 * for, what came out, and why. The written ones can be drilled here; the
 * spoken ones are fixed by saying them, so those point to Pronunciation.
 *
 * One tab of Progress, which owns the page title and the tab row.
 */
const Mistakes = () => {
  const { activeDialect } = useDialect();
  const { data: groups, isLoading, isError, isFetching, refetch } = useMistakes(activeDialect);
  const resolve = useResolveMistake();
  const start = useStartMistakeDrill(activeDialect);
  const [drill, setDrill] = useState<{ dialect: string; cards: DrillCard[] } | null>(null);

  const startDrill = async () => {
    try {
      const cards = await start.mutateAsync();
      if (cards.length > 0) setDrill({ dialect: activeDialect, cards });
      else toast.info("لا شيء للتدرّب عليه الآن.");
    } catch (error) {
      // The daily limit has raised its own notice.
      if (error instanceof LearnerToolError && error.code === "daily_limit_reached") return;
      toast.error("تعذّر تجهيز التدريب. حاول مرة أخرى.");
    }
  };

  // Made for the dialect it was asked in; after a switch it is no longer theirs to clear.
  if (drill && drill.dialect === activeDialect) {
    return <MistakeDrill cards={drill.cards} dialect={drill.dialect} onClose={() => setDrill(null)} />;
  }

  return (
    <>
      <header className="mb-5 pt-1">
        <h2 className="font-heading text-[28px] font-normal leading-[42px] text-foreground">أخطاؤك</h2>
        <p className="mt-1 text-body-sm leading-relaxed text-muted-foreground">ما الذي يتكرر تعثرك فيه بالإنجليزية.</p>
      </header>

      {isLoading ? (
        <div role="status" className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">نحمّل أخطاءك…</span>
        </div>
      ) : isError ? (
        <LoadError title="تعذّر تحميل أخطائك" onRetry={() => void refetch()} retrying={isFetching} />
      ) : !groups || groups.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-lg font-semibold leading-8 text-foreground">لا شيء عالق.</p>
          <p className="mx-auto mt-1 max-w-sm text-body-sm leading-relaxed text-muted-foreground">
            تظهر الأخطاء هنا بعد تدريبات التحدث والكتابة: النطق والمحاكاة وتدريب الجمل والمحادثة.
          </p>
        </div>
      ) : (
        <>
          {groups.some(canDrill) && (
            <div className="mb-7 rounded-2xl bg-accent p-5 text-accent-foreground">
              <h3 className="text-xl font-semibold leading-8">تدرّب على أخطائك</h3>
              <p className="mt-0.5 text-[15px] leading-7">أسئلة قصيرة من جملك أنت. ما تكتبه صحيحاً يخرج من القائمة.</p>
              <Button className="mt-4 w-full sm:w-auto" onClick={() => void startDrill()} disabled={start.isPending}>
                {start.isPending && <Loader2 className="animate-spin" aria-hidden />}
                {start.isPending ? "نجهّز التدريب…" : "ابدأ التدريب"}
              </Button>
            </div>
          )}

          <div className="space-y-8">
            {sectionMistakes(groups).map((section) => (
              <div key={section.kind}>
                <div className="flex items-end justify-between gap-3 border-b border-foreground/70 pb-1.5">
                  <h3 className="text-lg font-semibold leading-7">{labelForKind(section.kind)}</h3>
                  {section.kind === "mispronunciation" && (
                    <Link to="/pronunciation" className="inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-foreground underline-offset-4 hover:underline">
                      <span>درّب نطقك</span>
                      <ChevronNext className="h-4 w-4" aria-hidden />
                    </Link>
                  )}
                </div>
                {section.groups.map((group) => (
                  <MistakeEntry
                    key={`${group.dialect}-${group.target}`}
                    group={group}
                    onDismiss={() =>
                      resolve.mutate(group.ids, { onError: () => toast.error("تعذّر الحفظ. حاول مرة أخرى.") })
                    }
                    dismissing={resolve.isPending}
                  />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
};

interface MistakeEntryProps {
  group: MistakeGroup;
  onDismiss: () => void;
  dismissing: boolean;
}

function MistakeEntry({ group, onDismiss, dismissing }: MistakeEntryProps) {
  const said = group.attempts.slice(0, 2);
  return (
    // Named by its target, so each entry can be found by what it is about.
    <section aria-label={group.target} className="flex items-start gap-2 border-b border-border py-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-xl font-semibold leading-8 text-foreground [overflow-wrap:anywhere]">
          <bdi dir="ltr" lang="en" className="font-english">
            {group.target}
          </bdi>
        </p>
        {said.length > 0 && (
          <p className="text-[15px] leading-7 text-muted-foreground">
            <span className="me-2 text-xs">قلت</span>
            <bdi dir="ltr" lang="en" className="font-english">
              {said.join(" / ")}
            </bdi>
          </p>
        )}
        {group.why && (
          <p data-no-translate className="mt-0.5 text-[15px] leading-7 text-foreground">
            <bdi dir="rtl">{group.why}</bdi>
          </p>
        )}
        <p className="mt-1 flex flex-wrap gap-x-3 text-xs leading-5 text-muted-foreground">
          <span>{describeMistake(group)}</span>
          {group.sources.map((source) => (
            <span key={source}>{labelForSource(source)}</span>
          ))}
        </p>
      </div>
      <div className="flex shrink-0 items-center">
        <SpeakEnglish text={group.target} label="اسمعها منطوقة صحيحاً" />
        <Button variant="ghost" size="icon" onClick={onDismiss} disabled={dismissing} title="أتقنتها الآن" aria-label="أتقنتها الآن">
          <Check aria-hidden />
        </Button>
      </div>
    </section>
  );
}

export default Mistakes;
