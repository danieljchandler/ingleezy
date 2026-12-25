import { useMemo, useRef, useState } from "react";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { SpeakButton } from "@/components/shared/SpeakButton";
import { Eye, EyeOff } from "lucide-react";
import { useReaderSize } from "@/lib/readerSize";
import { splitSentences } from "@/lib/sentences";
import type { VocabItem } from "@/types/transcript";
import { cn } from "@/lib/utils";

/** One card's worth of English, plus the Arabic scaffold written about it. */
export interface EnglishReaderSentence {
  english: string;
  /** Dialect-Arabic translation of the line. */
  arabic?: string;
  /** Word-for-word Arabic gloss preserving the English word order. */
  literal?: string;
}

interface SentenceReaderProps {
  /** The whole English body, split on punctuation when `sentences` is absent. */
  body: string;
  /** Per-sentence text, when the generator authored it. */
  sentences?: EnglishReaderSentence[];
  /** Where a word saved from here came from, e.g. "souq-news". */
  source: string;
  /** Start with every translation showing (the learner's display preference). */
  revealByDefault?: boolean;
  /** Save a tapped word to the learner's deck; omitting it hides the save button. */
  onSaveWord?: (word: VocabItem) => void;
}

/**
 * A body of English read one sentence to a row: every word tappable for a
 * dialect gloss, the Arabic hidden behind a tap so the eye cannot cheat, a
 * voice for the line, and an Ask AI chip. The size of the English is the
 * learner's own (ReaderTools).
 *
 * The alternative — the body as one block with a translation under it — is the
 * hardest possible presentation of the hardest thing a learner reads, and it
 * is what this exists to replace.
 */
export const SentenceReader = ({
  body,
  sentences,
  source,
  revealByDefault = false,
  onSaveWord,
}: SentenceReaderProps) => {
  const { className: sizeClass } = useReaderSize();
  const lines = useMemo<EnglishReaderSentence[]>(() => {
    if (sentences && sentences.length > 0) {
      return sentences.filter((s) => typeof s.english === "string" && s.english.trim());
    }
    return splitSentences(body).map((english) => ({ english }));
  }, [sentences, body]);

  const initial = () =>
    revealByDefault ? new Set(lines.map((_, i) => i)) : new Set<number>();
  const [revealed, setRevealed] = useState<Set<number>>(initial);

  /**
   * Close everything when the body changes.
   *
   * `revealed` is a set of positions with no tie to the content, so swapping
   * `sentences` for another story left the same positions open: a reader who
   * revealed line 2 of one article opened the next with line 2 already
   * translated — which for a sentence-by-sentence exercise is precisely the
   * thing it exists to prevent.
   *
   * Keyed on the English rather than on the array identity, because the parent
   * rebuilds the list on every render.
   */
  const contentKey = `${revealByDefault}|${lines.map((l) => l.english).join(" ")}`;
  const lastContent = useRef(contentKey);
  if (lastContent.current !== contentKey) {
    lastContent.current = contentKey;
    setRevealed(initial());
  }

  const toggle = (i: number) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <ol className="divide-y divide-border">
      {lines.map((line, i) => {
        const isOpen = revealed.has(i);
        const hasTranslation = Boolean(line.arabic || line.literal);
        return (
          <li key={i} className="py-3">
            <p dir="ltr" lang="en" data-no-translate className={cn("font-english", sizeClass)}>
              <TappableEnglishText
                text={line.english}
                sentenceArabic={line.arabic}
                source={source}
                onSaveWord={onSaveWord}
              />
            </p>
            <div className="mt-1 flex items-center gap-1">
              {hasTranslation && (
                <button
                  type="button"
                  onClick={() => toggle(i)}
                  aria-expanded={isOpen}
                  className="-ms-2 flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {isOpen ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  {isOpen ? "أخفِ الترجمة" : "أظهر الترجمة"}
                </button>
              )}
              <SpeakButton text={line.english} className={hasTranslation ? undefined : "-ms-3"} />
              {/*
                No whole-body fallback for the missing scaffold: a line whose
                Arabic was never authored is better described as absent than
                labelled with the article's summary — that label is what the
                word lookup and the assistant would then treat as this
                sentence's meaning.
              */}
              <AskAISentence arabic={line.arabic ?? ""} english={line.english} variant="chip" className="ms-auto" />
            </div>
            {/* `invisible` matters beyond the fade: the collapsed grid clips
                the scaffold visually, but the paragraphs inside still report
                their own bounding boxes, so a screen reader or an assertion
                would find "hidden" Arabic that the reveal exists to hide. */}
            <div
              className={cn(
                "grid transition-all duration-200",
                isOpen
                  ? "grid-rows-[1fr] opacity-100"
                  : "grid-rows-[0fr] opacity-0 invisible",
              )}
            >
              <div dir="rtl" lang="ar" data-no-translate className="space-y-1 overflow-hidden font-arabic">
                {line.arabic && <p className="text-base leading-7 text-foreground">{line.arabic}</p>}
                {line.literal && <p className="text-sm leading-6 text-muted-foreground">{line.literal}</p>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
};
