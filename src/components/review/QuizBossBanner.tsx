import { Crown, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface QuizBossBannerProps {
  lapses: number;
  mnemonic?: string | null;
  pictureUrl?: string | null;
  answered: boolean;
  hookOpen: boolean;
  onOpenHook: () => void;
  className?: string;
}

/**
 * The boss card's header: opens the session on the learner's most-missed due card.
 */
export const QuizBossBanner = ({
  lapses,
  mnemonic,
  pictureUrl,
  answered,
  hookOpen,
  onOpenHook,
  className,
}: QuizBossBannerProps) => {
  const hook = mnemonic?.trim() || null;
  const shown = hookOpen || answered;
  const hasAid = !!hook || !!pictureUrl;
  return (
    <section
      aria-label="بطاقة التحدي"
      className={cn("rounded-2xl border border-primary/30 bg-primary/5 p-4 mb-4 text-center", className)}
    >
      <p className="flex items-center justify-center gap-1.5 text-xs font-semibold tracking-wide text-primary">
        <Crown className="h-3.5 w-3.5" aria-hidden />
        بطاقة التحدي
      </p>
      <p className="text-sm text-muted-foreground mt-1">
        أكثر كلمة أخطأت فيها اليوم: أخطأت فيها {lapses === 1 ? "مرة واحدة" : `${lapses} مرات`}. أجب عنها بشكل صحيح لبدء الجلسة.
      </p>
      {hasAid && !shown && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenHook}
          aria-expanded={false}
          className="mt-2 gap-1.5 text-muted-foreground"
        >
          <Lightbulb className="h-4 w-4" />
          {hook ? "أظهر تلميح التذكّر" : "أظهر الصورة"}
        </Button>
      )}
      <div aria-live="polite">
        {hasAid && shown && (
          <div className="animate-in fade-in duration-200">
            {pictureUrl && (
              <div className="mt-3 mx-auto max-w-[12rem] rounded-lg overflow-hidden bg-muted aspect-[4/3]">
                <img src={pictureUrl} alt="" className="w-full h-full object-cover" />
              </div>
            )}
            {hook && <p className="mt-3 text-sm text-foreground italic">{hook}</p>}
          </div>
        )}
      </div>
    </section>
  );
};
