import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BarsChart } from "@/components/progress/BarsChart";
import { ProgressSection } from "@/components/progress/ProgressSection";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { Button } from "@/components/ui/button";
import { useDialect } from "@/contexts/DialectContext";
import { supabase } from "@/integrations/supabase/client";
import { dayMonthText, fullDayText } from "@/lib/dayText";
import { AR } from "@/lib/strings";

interface PlacementRow {
  dialect: string;
  cefr_level: string;
  confidence: number | null;
  taken_at: string;
}

const CEFR_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** Assessments older than this deserve a re-check — levels move. */
export const RECHECK_AFTER_DAYS = 90;

const checkedText = (days: number) =>
  days === 0 ? "آخر فحص اليوم." : days === 1 ? "آخر فحص أمس." : `آخر فحص قبل ${AR.streak.days(days)}.`;

/**
 * The learner's assessed-level trajectory for the active dialect: every
 * placement they've completed, oldest to newest, with a re-check nudge once
 * the latest is stale. Progress on a recognised scale is the one number a
 * learner can show someone else — XP can't do that.
 */
export function LevelJourneyCard() {
  const { activeDialect } = useDialect();
  const [rows, setRows] = useState<PlacementRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error: failure } = await supabase.functions.invoke("placement-quiz", {
        body: { action: "history" },
      });
      if (cancelled) return;
      if (!failure && Array.isArray(data?.history)) setRows(data.history as PlacementRow[]);
      else setError(failure ?? new Error("placement history came back empty"));
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (error) {
    return (
      <ProgressSection title="مستواك في الإنجليزية">
        <QueryErrorState size="inline" error={error} onRetry={retry} title="تعذّر تحميل سجل مستواك" />
      </ProgressSection>
    );
  }
  if (rows === null) return null; // no card until we know; nothing to skeleton

  const dialectRows = rows.filter((row) => row.dialect === activeDialect);
  const latest = dialectRows.at(-1);
  const previous = dialectRows.at(-2);

  if (!latest) {
    return (
      <ProgressSection title="مستواك في الإنجليزية">
        <p className="text-[15px] leading-7">
          أجب عن أسئلة قصيرة واعرف مستواك من A1 إلى C2. أعد الاختبار كلما تقدّمت، وترى الفرق هنا.
        </p>
        <Button asChild className="mt-3 min-h-11">
          <Link to="/placement">حدّد مستواي</Link>
        </Button>
      </ProgressSection>
    );
  }

  const daysSince = Math.max(0, Math.floor((Date.now() - new Date(latest.taken_at).getTime()) / 86_400_000));
  const stale = daysSince >= RECHECK_AFTER_DAYS;
  const moved = previous ? CEFR_ORDER.indexOf(latest.cefr_level) - CEFR_ORDER.indexOf(previous.cefr_level) : 0;
  const shown = dialectRows.slice(-8);

  return (
    <ProgressSection
      title="مستواك في الإنجليزية"
      action={<span className="font-display text-3xl font-bold leading-9">{latest.cefr_level}</span>}
    >
      {shown.length > 1 && (
        <div className="mb-3">
          <BarsChart
            label="سجل المستويات"
            max={CEFR_ORDER.length}
            format={(value) => CEFR_ORDER[value - 1]}
            bars={shown.map((row, i) => ({
              key: `${row.taken_at}-${i}`,
              value: CEFR_ORDER.indexOf(row.cefr_level) + 1 || null,
              label: i === 0 || i === shown.length - 1 ? dayMonthText(row.taken_at) : undefined,
              title: `${fullDayText(row.taken_at)}: ${row.cefr_level}`,
              strong: i === shown.length - 1,
            }))}
          />
        </div>
      )}
      {moved > 0 && <p className="font-semibold leading-7">{`كنت في ${previous!.cefr_level}، وصرت في ${latest.cefr_level}.`}</p>}
      <p className="text-sm leading-6 text-muted-foreground">
        {stale
          ? `آخر فحص قبل ${daysSince} يوم. المستويات تتغيّر، فاعرف أين أنت الآن.`
          : `${checkedText(daysSince)} نقترح فحصاً جديداً كل ${RECHECK_AFTER_DAYS} يوماً.`}
      </p>
      {stale && (
        <Button asChild className="mt-3 min-h-11">
          <Link to="/placement">أعد تحديد مستواي</Link>
        </Button>
      )}
    </ProgressSection>
  );
}
