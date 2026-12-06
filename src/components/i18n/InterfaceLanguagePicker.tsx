import { useInterfaceLanguage } from "@/hooks/useInterfaceLanguage";
import type { InterfaceLanguage } from "@/lib/interfaceLanguage";
import { cn } from "@/lib/utils";

/**
 * Each option names itself in both languages and is kept out of the English
 * layer: whoever switched the interface into a language they can't read must
 * still be able to find the way back.
 */
const OPTIONS: { value: InterfaceLanguage; ar: string; en: string }[] = [
  { value: "ar", ar: "العربية", en: "Arabic" },
  { value: "en", ar: "الإنجليزية", en: "English" },
  { value: "hybrid", ar: "إنجليزية + مساعدة بالعربية", en: "English + Arabic help" },
];

export function InterfaceLanguagePicker({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage } = useInterfaceLanguage();
  return (
    <div
      data-no-translate
      role="radiogroup"
      aria-label="Interface language · لغة الواجهة"
      className={cn("flex gap-2", compact ? "flex-wrap justify-center" : "flex-col sm:flex-row")}
    >
      {OPTIONS.map(({ value, ar, en }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={language === value}
          onClick={() => setLanguage(value)}
          className={cn(
            "coarse:min-h-11 flex-1 rounded-2xl border text-center transition-colors",
            compact ? "px-3 py-1 text-xs" : "px-3 py-2 text-sm",
            language === value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:border-primary/40",
          )}
        >
          <span className="block font-medium">{en}</span>
          {!compact && (
            <span dir="rtl" lang="ar" className="block font-arabic text-xs opacity-80">
              {ar}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
