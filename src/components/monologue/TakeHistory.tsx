import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MonologueAttempt } from "@/hooks/useMonologueAttempts";
import { figure, formatClock } from "@/lib/monologueTasks";

/** Day and month in digits, which read the same in both interface languages. */
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}`;
};

interface TakeHistoryProps {
  attempts: MonologueAttempt[] | undefined;
  isError: boolean;
  onRetry: () => void;
}

/** Earlier takes, newest first, with the rate beside each so the direction shows. */
export function TakeHistory({ attempts, isError, onRetry }: TakeHistoryProps) {
  return (
    <section aria-labelledby="take-history">
      <h2 id="take-history" className="text-subtitle font-semibold">
        تسجيلاتك السابقة
      </h2>
      {isError ? (
        <div role="alert" className="mt-2">
          <p className="text-[15px] leading-7 text-muted-foreground">تعذّر تحميل تسجيلاتك.</p>
          <Button variant="outline" className="mt-2" onClick={onRetry}>
            حاول مرة أخرى
          </Button>
        </div>
      ) : !attempts ? (
        <p role="status" className="mt-3">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">جارٍ التحميل…</span>
        </p>
      ) : attempts.length === 0 ? (
        <p className="mt-1 text-[15px] leading-7 text-muted-foreground">سيظهر أول تسجيل لك هنا، لتقارن به ما بعده.</p>
      ) : (
        <ol className="mt-2 border-t border-border">
          {attempts.slice(0, 8).map((attempt) => {
            const rate = figure(attempt.metrics, "wordsPerMinute");
            return (
              <li key={attempt.id} className="flex items-center gap-4 border-b border-border py-3">
                <span className="w-11 shrink-0 text-[13px] tabular-nums text-muted-foreground" dir="ltr">
                  {shortDate(attempt.created_at)}
                </span>
                <span className="min-w-0 flex-1">
                  <span dir="ltr" lang="en" className="line-clamp-2 text-left font-english text-[15px] leading-6">
                    {attempt.prompt_text ?? "—"}
                  </span>
                </span>
                <span className="shrink-0 text-end">
                  <span className="block text-lg font-semibold leading-6 tabular-nums">{rate === null ? "—" : Math.round(rate)}</span>
                  <span className="block text-xs text-muted-foreground">كلمة/دقيقة</span>
                </span>
                <span className="w-9 shrink-0 text-end text-[13px] tabular-nums text-muted-foreground" dir="ltr">
                  {formatClock(attempt.duration_ms / 1000)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
