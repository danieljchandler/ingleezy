import { useMemo } from "react";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import type { VocabularyWord } from "@/hooks/useTopic";
import { wordOptions } from "@/lib/courseLesson";
import { ArabicText } from "./ArabicText";
import { SayButton } from "./SayButton";

/** Meeting a word: how it sounds, what it means, and one line it lives in. */
export function WordStep({ word }: { word: VocabularyWord }) {
  return (
    <article data-no-translate className="rounded-[28px] bg-card p-5">
      <div dir="ltr" className="flex items-start justify-between gap-3">
        <h1 lang="en" className="min-w-0 break-words text-start font-display text-4xl font-bold leading-tight">{word.word_english}</h1>
        <SayButton text={word.word_english.replace(/…/g, "")} large />
      </div>
      <p dir="rtl" lang="ar" className="mt-3 font-arabic text-2xl font-semibold leading-[42px]">{word.word_arabic}</p>
      {word.example_english && (
        <div dir="ltr" className="mt-4 flex items-start gap-2 border-t border-border pt-4">
          <div className="min-w-0 flex-1">
            <p lang="en" className="text-start font-english text-[17px] leading-7">{word.example_english}</p>
            {word.example_arabic && (
              <p dir="rtl" lang="ar" className="text-start font-arabic text-[15px] leading-7 text-muted-foreground">{word.example_arabic}</p>
            )}
          </div>
          <SayButton text={word.example_english} />
        </div>
      )}
      {word.teaching_note && (
        <p dir="rtl" lang="ar" className="mt-4 rounded-2xl bg-muted px-4 py-3 font-arabic text-[15px] leading-7"><ArabicText>{word.teaching_note}</ArabicText></p>
      )}
    </article>
  );
}

interface WordQuizStepProps {
  word: VocabularyWord;
  words: VocabularyWord[];
  /** Asks for the meaning of the English instead of the English for a meaning. */
  fromEnglish: boolean;
  picked: string | null;
  onPick: (wordId: string) => void;
}

export function WordQuizStep({ word, words, fromEnglish, picked, onPick }: WordQuizStepProps) {
  // Dealt once per word: a new deal on every render would move the answers under the thumb.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const options = useMemo(() => wordOptions(word, words), [word.id]);
  return (
    <div>
      <p className="text-[13px] leading-5 text-muted-foreground">{fromEnglish ? "ما معناها؟" : "كيف تقولها بالإنجليزية؟"}</p>
      <div data-no-translate className="mb-5 mt-1 flex items-center justify-between gap-3" dir={fromEnglish ? "ltr" : "rtl"}>
        <h1
          lang={fromEnglish ? "en" : "ar"}
          className={fromEnglish ? "min-w-0 break-words text-start font-display text-3xl font-bold leading-tight" : "min-w-0 font-arabic text-3xl font-semibold leading-[52px]"}
        >
          {fromEnglish ? word.word_english : word.word_arabic}
        </h1>
        {fromEnglish && <SayButton text={word.word_english.replace(/…/g, "")} large />}
      </div>
      <div className="space-y-2">
        {options.map((option) => (
          <AnswerChoice
            key={option.id}
            arabic={fromEnglish}
            answered={picked !== null}
            isAnswer={option.id === word.id}
            isPicked={option.id === picked}
            onPick={() => onPick(option.id)}
          >
            {fromEnglish ? option.word_arabic : option.word_english}
          </AnswerChoice>
        ))}
      </div>
    </div>
  );
}
