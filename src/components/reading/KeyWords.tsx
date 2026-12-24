import { Check, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface KeyWord {
  english: string;
  arabic: string;
}

/**
 * The words worth keeping from a text, one tap to save each. The meaning shows
 * only when the page's Arabic does, so the list never answers the reading.
 */
export function KeyWords({
  title,
  words,
  showArabic = false,
  isSaved,
  onSave,
  className,
}: {
  title: string;
  words: KeyWord[];
  showArabic?: boolean;
  isSaved?: (word: KeyWord) => boolean;
  onSave: (word: KeyWord) => void;
  className?: string;
}) {
  if (words.length === 0) return null;
  return (
    <section aria-label={title} className={className}>
      <h2 className="font-sans text-[13px] font-normal leading-5 text-muted-foreground">{title}</h2>
      <div dir="ltr" data-no-translate className="mt-2 flex flex-wrap gap-2">
        {words.map((word, i) => {
          const saved = isSaved?.(word) ?? false;
          const Icon = saved ? Check : Plus;
          return (
            <button
              key={`${word.english}-${i}`}
              type="button"
              disabled={saved}
              onClick={() => onSave(word)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-[15px] font-semibold transition-colors hover:bg-muted",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                saved && "text-muted-foreground",
              )}
            >
              <span lang="en" className="font-english">{word.english}</span>
              {showArabic && word.arabic && (
                <span dir="rtl" lang="ar" className="font-arabic text-[13px] font-normal text-muted-foreground">{word.arabic}</span>
              )}
              <Icon className="h-4 w-4" aria-hidden />
            </button>
          );
        })}
      </div>
    </section>
  );
}
