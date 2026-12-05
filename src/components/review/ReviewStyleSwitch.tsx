import { Layers, Sparkles } from "lucide-react";
import { useReviewStyle } from "@/hooks/useReviewStyle";
import type { ReviewStyle } from "@/lib/reviewStyle";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: ReviewStyle; label: string; icon: typeof Layers; title: string }> = [
  { value: "flashcards", label: "بطاقات", icon: Layers, title: "البطاقات: اقلب البطاقة وقيّم نفسك" },
  { value: "quiz", label: "اختبار", icon: Sparkles, title: "الاختبار: أجب عن الأسئلة والتطبيق يقيّم مستواك" },
];

/**
 * The "how you review" switch in a review page's header.
 */
export const ReviewStyleSwitch = ({ className }: { className?: string }) => {
  const { style, setStyle } = useReviewStyle();
  return (
    <div
      role="radiogroup"
      aria-label="طريقة المراجعة"
      className={cn("inline-flex items-center rounded-xl border border-border bg-card p-0.5", className)}
    >
      {OPTIONS.map(({ value, label, icon: Icon, title }) => {
        const active = style === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            title={title}
            onClick={() => setStyle(value)}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1 coarse:min-h-11 text-sm font-medium transition-colors",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
};
