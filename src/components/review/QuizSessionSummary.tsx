import { ArrowDownRight, ArrowUpRight, Flame, Target } from "lucide-react";
import { quizAccuracy, type QuizSessionStats } from "@/lib/quizSession";

interface QuizSessionSummaryProps {
  stats: QuizSessionStats;
}

/**
 * Four numbers summarizing the finished quiz session.
 */
export const QuizSessionSummary = ({ stats }: QuizSessionStats extends never ? never : QuizSessionSummaryProps) => {
  const accuracy = quizAccuracy(stats);
  if (accuracy == null) return null;

  const tiles = [
    { icon: Target, value: `${Math.round(accuracy * 100)}%`, label: "إجابات صحيحة" },
    { icon: Flame, value: String(stats.bestCombo), label: "أطول سلسلة" },
    { icon: ArrowUpRight, value: String(stats.promotions), label: "ارتقت" },
    { icon: ArrowDownRight, value: String(stats.demotions), label: "تراجعت" },
  ];

  return (
    <div className="grid grid-cols-4 gap-2 mb-8" role="list" aria-label="ملخص جلسة الاختبار">
      {tiles.map(({ icon: Icon, value, label }) => (
        <div key={label} role="listitem" className="bg-card rounded-xl p-3 border border-border">
          <Icon className="h-5 w-5 text-primary mx-auto mb-1.5" aria-hidden />
          <p className="text-lg font-bold text-foreground tabular-nums">{value}</p>
          <p className="text-[11px] text-muted-foreground">{label}</p>
        </div>
      ))}
    </div>
  );
};
