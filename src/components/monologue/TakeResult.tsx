import { ArrowDown, ArrowUp, ChevronDown, Minus } from "lucide-react";
import { StatBand, type Stat } from "@/components/caption";
import { ListenButton } from "@/components/shared/ListenButton";
import { compareTakes, formatClock, type Comparison, type FigureKey, type MonologueResult } from "@/lib/monologueTasks";
import { cn } from "@/lib/utils";

const FIGURE_LABEL: Record<FigureKey, string> = {
  wordsPerMinute: "كلمات في الدقيقة",
  wordCount: "كلمات قلتها",
  pausesPerMinute: "وقفات في الدقيقة",
  fillerCount: "ترددات مثل um",
};

const CHANGE = {
  better: { label: "أحسن", icon: ArrowUp },
  worse: { label: "أقل من قبل", icon: ArrowDown },
  same: { label: "مثل قبل", icon: Minus },
} as const;

function Compared({ rows }: { rows: Comparison[] }) {
  return (
    <section aria-labelledby="take-compared">
      <h2 id="take-compared" className="text-subtitle font-semibold">
        هذه المرة والمرة السابقة
      </h2>
      <table className="mt-2 w-full text-start">
        <thead className="text-[13px] leading-6 text-muted-foreground">
          <tr className="border-b border-border">
            <td />
            <th scope="col" className="py-1 text-start font-normal">السابقة</th>
            <th scope="col" className="py-1 text-start font-normal">الآن</th>
            <td />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, before, now, change }) => {
            const { label, icon: Icon } = CHANGE[change];
            return (
              <tr key={key} className="border-b border-border">
                <th scope="row" className="py-3 text-start text-[15px] font-normal leading-6">{FIGURE_LABEL[key]}</th>
                <td className="tabular-nums text-muted-foreground">{Math.round(before)}</td>
                <td className="text-lg font-semibold tabular-nums">{Math.round(now)}</td>
                <td className={cn("text-[13px]", change === "better" ? "text-success-ink" : "text-muted-foreground")}>
                  <span className="flex items-center justify-end gap-1">
                    {label}
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** One take: the figures, what moved since the last one, what to fix, and a better way to say it. */
export function TakeResult({ result, before }: { result: MonologueResult; before: unknown }) {
  const { metrics, feedback, transcript, timingsAvailable } = result;
  const stats: Stat[] = [
    { value: metrics.wordsPerMinute === null ? "—" : Math.round(metrics.wordsPerMinute), label: "كلمة في الدقيقة" },
    { value: formatClock(metrics.durationSec), label: "مدة كلامك" },
    ...(metrics.pauseCount === null ? [] : [{ value: metrics.pauseCount, label: "وقفات" }]),
  ];
  const compared = before ? compareTakes(before, metrics) : [];

  return (
    <div className="space-y-8">
      <div>
        <StatBand stats={stats} />
        {!timingsAvailable && (
          <p className="mt-2 text-[13px] leading-6 text-muted-foreground">لم نستطع قياس الوقفات في هذا التسجيل.</p>
        )}
        {feedback && (
          <p data-no-translate className="mt-4 text-lg leading-8">
            {feedback.praise_ar}
          </p>
        )}
      </div>

      {compared.length > 0 && <Compared rows={compared} />}

      {feedback && feedback.corrections.length > 0 && (
        <section aria-labelledby="take-fixes">
          <h2 id="take-fixes" className="text-subtitle font-semibold">
            أصلح هذا أولاً
          </h2>
          <ul className="mt-2 border-t border-border">
            {feedback.corrections.map((c) => (
              <li key={c.said} className="border-b border-border py-4">
                <div dir="ltr" lang="en" className="font-english leading-7">
                  <p className="text-muted-foreground line-through decoration-destructive">{c.said}</p>
                  <p className="text-lg font-semibold">{c.better}</p>
                </div>
                <p data-no-translate className="mt-1 text-[15px] leading-7">
                  {c.note_ar}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {feedback?.better_version && (
        <section aria-labelledby="take-better" className="rounded-[28px] bg-card p-5">
          <h2 id="take-better" className="text-subtitle font-semibold">
            قلها هكذا في المرة القادمة
          </h2>
          <p dir="ltr" lang="en" className="mt-2 font-english text-lg leading-8">
            {feedback.better_version}
          </p>
          {feedback.better_version_ar && (
            <p data-no-translate className="mt-2 text-[15px] leading-7 text-muted-foreground">
              {feedback.better_version_ar}
            </p>
          )}
          <ListenButton text={feedback.better_version} className="mt-4" />
        </section>
      )}

      {!feedback && (
        <p className="text-[15px] leading-7 text-muted-foreground">
          {metrics.wordCount < 5
            ? "قلت كلمات قليلة، فلا تصحيح هذه المرة. جرّب أن تتكلّم أكثر."
            : "لم نستطع تصحيح كلامك هذه المرة، لكن الأرقام صحيحة."}
        </p>
      )}

      <details className="group border-t border-border pt-3">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[15px] font-semibold">
          ما سمعناه منك
          <ChevronDown className="h-5 w-5 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <p dir="ltr" lang="en" className="mt-1 font-english leading-7">
          {transcript}
        </p>
      </details>
    </div>
  );
}
