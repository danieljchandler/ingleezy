import { findEnglishWordSpan } from "@/lib/quizGrading";

/** The sentence a word was saved from, with the word marked in it, and its Arabic. */
export function CardSentence({ english, arabic, word }: { english?: string | null; arabic?: string | null; word: string }) {
  if (!english && !arabic) return null;
  const span = english ? findEnglishWordSpan(english, word) : null;
  return (
    <div data-no-translate className="space-y-1">
      {english && (
        <p dir="ltr" lang="en" className="font-english text-lg leading-7 text-foreground">
          {span ? (
            <>
              {english.slice(0, span.start)}
              <mark className="rounded-md bg-accent px-1 text-accent-foreground">{english.slice(span.start, span.end)}</mark>
              {english.slice(span.end)}
            </>
          ) : (
            english
          )}
        </p>
      )}
      {arabic && (
        <p dir="rtl" lang="ar" className="text-sm leading-6 text-muted-foreground">
          {arabic}
        </p>
      )}
    </div>
  );
}
