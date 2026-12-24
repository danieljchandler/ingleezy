import { ArrowDownRight, ArrowUpRight, Flame } from "lucide-react";
import type { QuizSessionStats } from "@/lib/quizSession";

interface QuizSessionSummaryProps {
  stats: QuizSessionStats;
}

/**
 * What only a quiz can tell: the longest run, and how many words moved a step
 * up or down the ladder. How many were right is on SessionSummary, which both
 * review styles share.
 */
export const QuizSessionSummary = ({ stats }: QuizSessionSummaryProps) => {
  if (stats.answered === 0) return null;

  const tiles = [
    { icon: Flame, value: stats.bestCombo, label: "أطول سلسلة" },
    { icon: ArrowUpRight, value: stats.promotions, label: "ارتقت" },
    { icon: ArrowDownRight, value: stats.demotions, label: "تراجعت" },
  ];

  return (
    <div className="grid grid-cols-3 gap-2" role="list" aria-label="ملخص جلسة الاختبار">
      {tiles.map(({ icon: Icon, value, label }) => (
        <div key={label} role="listitem" className="rounded-2xl bg-card p-4 text-center">
          <p className="flex items-center justify-center gap-1.5 text-2xl font-bold tabular-nums text-foreground">
            <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
            {value}
          </p>
          <p className="text-[13px] leading-5 text-muted-foreground">{label}</p>
        </div>
      ))}
    </div>
  );
};
