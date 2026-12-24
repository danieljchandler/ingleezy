import { StatBand } from "@/components/caption/StatBand";
import { useReviewStreak } from "@/hooks/useReviewStreak";
import { tallyTotals, type SessionTally } from "@/lib/sessionTally";

const MAX_WATCH = 5;

/**
 * What this visit added up to: answers, how many were right, the time it took,
 * the streak, and the words that got away. Nothing at all when nothing was
 * answered, because arriving at an empty deck is not a session.
 */
export const SessionSummary = ({ tally }: { tally: SessionTally }) => {
  const { days } = useReviewStreak();
  const totals = tallyTotals(tally);
  if (!totals) return null;

  const minutes = Math.round(totals.timeMs / 60_000);
  const watch = totals.watch.slice(0, MAX_WATCH);

  return (
    <section aria-label="ملخص الجلسة" className="space-y-6">
      <StatBand
        stats={[
          { value: totals.cards, label: "بطاقات" },
          { value: `${Math.round(totals.accuracy * 100)}%`, label: "تذكّرتها" },
          { value: <span dir="ltr">{minutes < 1 ? "<1" : minutes}</span>, label: "دقائق" },
          ...(days > 0 ? [{ value: days, label: "أيام متتالية" }] : []),
        ]}
      />
      {watch.length > 0 && (
        <div>
          <h2 className="mb-1 text-lg font-semibold text-foreground">كلمات تحتاج انتباهك</h2>
          <ul data-no-translate>
            {watch.map(({ key, english, arabic }) => (
              <li key={key} className="flex min-h-14 items-center justify-between gap-4 border-b border-border py-2">
                <span className="min-w-0 text-sm text-muted-foreground">{arabic}</span>
                <span dir="ltr" lang="en" className="min-w-0 break-words font-english text-xl font-bold text-foreground">
                  {english}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
