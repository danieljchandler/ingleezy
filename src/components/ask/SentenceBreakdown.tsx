import { AskAISentence } from "@/components/shared/AskAISentence";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { useSaveTappedWord } from "@/hooks/useSaveTappedWord";
import type { TranslatedSentence } from "@/hooks/useTranslateText";

/** An English text sentence by sentence: the English, what it means, its word order, and a note. */
export function SentenceBreakdown({ sentences }: { sentences: TranslatedSentence[] }) {
  const saveWord = useSaveTappedWord("translate-text");
  return (
    <ol data-no-translate>
      {sentences.map((s, i) => (
        <li key={i} className="space-y-2 border-b border-border py-5 first:pt-2">
          <p dir="ltr" className="text-start text-xl leading-9">
            <TappableEnglishText text={s.english} sentenceArabic={s.arabic} source="translate-text" onSaveWord={saveWord} />
          </p>
          <p dir="rtl" className="text-base leading-8">
            {s.arabic}
          </p>
          {s.literal && (
            <p dir="rtl" className="text-sm leading-6 text-muted-foreground">
              {s.literal}
            </p>
          )}
          {s.note && (
            <p dir="rtl" className="rounded-2xl bg-muted px-4 py-2.5 text-sm leading-6">
              {s.note}
            </p>
          )}
          <AskAISentence arabic={s.arabic} english={s.english} variant="chip" />
        </li>
      ))}
    </ol>
  );
}
