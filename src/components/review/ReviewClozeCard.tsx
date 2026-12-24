import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Check, X, Volume2, Loader2, Quote } from "lucide-react";
import { quizOptionClass } from "@/components/review/quizOption";
import { ReviewCard } from "@/components/review/ReviewCard";
import { ReviewStage } from "@/components/review/ReviewStage";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { buildChoices } from "@/lib/quizDistractors";
import { findEnglishWordSpan } from "@/lib/quizGrading";
import { cn } from "@/lib/utils";

interface Props {
  wordArabic: string;
  wordEnglish: string;
  /** The ENGLISH sentence the blank lives in. */
  sentenceText: string;
  /** Arabic translation of the sentence, revealed on demand after answering. */
  sentenceArabic?: string | null;
  /** Recorded audio of the sentence, when it exists and is English audio. */
  sentenceAudioUrl?: string | null;
  distractors: string[]; // other English words from the due queue
  /** Optional Arabic meaning hint shown above the blank (quiz step 1). */
  hintArabic?: string | null;
  /** Optional deterministic seed for choice ordering. */
  seed?: string;
  /** Strip TTS/translation/AI extras (used in lightning round). */
  bare?: boolean;
  /** The other end of the card's top line: the quiz step. */
  detail?: ReactNode;
  /** The bottom bar: "continue", once answered. */
  action?: ReactNode;
  /** The flashcard's own tool row and details, under the options. */
  tools?: ReactNode;
  details?: ReactNode;
  /** Turned without a pick ("I don't know"): the answer shows and nothing is graded here. */
  revealed?: boolean;
  onAnswered?: (correct: boolean) => void;
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Replace first occurrence of the target word with a blank using the same span
// matcher that gates cloze selection in QuizCardFrame / LightningRound.
const buildCloze = (sentence: string, word: string) => {
  const span = findEnglishWordSpan(sentence, word);
  if (!span) return null;
  return {
    before: sentence.slice(0, span.start),
    after: sentence.slice(span.end),
  };
};

export const ReviewClozeCard = ({
  wordArabic,
  wordEnglish,
  sentenceText,
  sentenceArabic,
  sentenceAudioUrl,
  distractors,
  hintArabic,
  seed,
  bare = false,
  detail,
  action,
  tools,
  details,
  revealed = false,
  onAnswered,
}: Props) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const done = selected != null || revealed;
  const right = selected == null || selected === wordEnglish;

  const cloze = useMemo(() => buildCloze(sentenceText, wordEnglish), [sentenceText, wordEnglish]);

  // Sentence with the target word masked out so the audio doesn't reveal the
  // answer. Recorded sentence audio always contains the word, so we ignore it
  // for cloze cards and synthesise a masked version instead. After the learner
  // answers, we fall back to the full audio so they can hear it in context.
  const maskedSentence = useMemo(() => {
    if (!cloze) return sentenceText;
    return `${cloze.before} ... ${cloze.after}`.replace(/\s+/g, " ").trim();
  }, [cloze, sentenceText]);

  const options = useMemo(() => {
    // Only keep Latin-script options so we never offer Arabic answers when
    // the blank requires an English word.
    const LATIN_RE = /[A-Za-z]/;
    const pool = distractors.filter(
      (d) => d && d.toLowerCase() !== wordEnglish.toLowerCase() && LATIN_RE.test(d),
    );
    if (seed) {
      return buildChoices(wordEnglish, pool, seed);
    }
    const picks = shuffle(pool).slice(0, 3);
    return shuffle([wordEnglish, ...picks]);
  }, [distractors, wordEnglish, seed]);

  // Reset when card changes
  useEffect(() => {
    setSelected(null);
    setShowTranslation(false);
  }, [wordEnglish, sentenceText, seed]);

  // Masked-sentence TTS (used before the learner answers). English voice —
  // the sentence is the English target material.
  const { ttsUrl: maskedUrl, isLoading: maskedLoading } = useAzureTTS({
    text: maskedSentence,
    skip: bare || !cloze,
    voice: "en-US-JennyNeural",
  });
  // Full-sentence TTS fallback (used after answering, when no recording exists).
  const { ttsUrl: fullTtsUrl, isLoading: fullTtsLoading } = useAzureTTS({
    text: sentenceText,
    skip: bare || Boolean(sentenceAudioUrl) || !done,
    voice: "en-US-JennyNeural",
  });
  const fullAudioUrl = sentenceAudioUrl || fullTtsUrl;
  const audioUrl = !done ? maskedUrl : fullAudioUrl;
  const ttsLoading = !done ? maskedLoading : fullTtsLoading;

  const playAudio = (url: string) => {
    const a = new Audio(url);
    a.play().catch(console.error);
  };

  // Auto-play sentence audio once available
  useEffect(() => {
    if (!bare && audioUrl) playAudio(audioUrl);
  }, [bare, audioUrl, sentenceText]);

  if (!cloze) {
    // Word not found in sentence — caller should fall back to standard card
    return null;
  }

  const handleSelect = (opt: string) => {
    if (done) return;
    setSelected(opt);
    onAnswered?.(opt === wordEnglish);
  };

  return (
    <ReviewStage
      card={
        <ReviewCard label="أكمل الكلمة الناقصة" detail={detail}>
          {hintArabic && (
            <span className="rounded-full bg-muted px-3 py-1 text-[13px] font-medium leading-5 text-muted-foreground">
              المعنى: {hintArabic}
            </span>
          )}

          {/* Sentence with blank */}
          <div
            dir="ltr"
            lang="en"
            className={cn(
              "font-english font-semibold leading-relaxed text-foreground",
              sentenceText.length > 60 ? "text-xl lg:text-3xl" : "text-[26px] lg:text-4xl",
            )}
          >
            <span>{cloze.before}</span>
            <span
              className={cn(
                "mx-1 inline-block min-w-[4.5rem] rounded-lg border-2 px-2 align-baseline leading-normal transition-colors",
                !done && "border-dashed border-muted-foreground text-muted-foreground",
                done && right && "border-solid border-success bg-success text-success-foreground",
                done && !right && "border-solid border-destructive bg-destructive text-destructive-foreground",
              )}
            >
              {selected ?? (done ? wordEnglish : "___")}
            </span>
            <span>{cloze.after}</span>
          </div>

          {!bare && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => audioUrl && playAudio(audioUrl)}
                disabled={!audioUrl || ttsLoading}
                aria-label={!done ? "شغّل الجملة مع حجب الكلمة" : "شغّل الجملة كاملة"}
                className="grid h-11 w-11 place-items-center rounded-full bg-muted text-foreground transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              >
                {ttsLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <span className="text-[13px] text-muted-foreground">{!done ? "الكلمة محجوبة" : "الجملة كاملة"}</span>
            </div>
          )}

          {done && !bare && (
            <div className="animate-in fade-in duration-300">
              <p className="text-lg text-foreground">
                <span dir="ltr" className="font-english font-bold">{wordEnglish}</span>
                <span data-no-translate className="text-muted-foreground"> — {wordArabic}</span>
              </p>
              {sentenceArabic &&
                (!showTranslation ? (
                  <Button
                    variant="ghost"
                    className="h-11 gap-1.5 text-muted-foreground"
                    onClick={() => setShowTranslation(true)}
                  >
                    <Quote className="h-4 w-4" />
                    أظهر الترجمة
                  </Button>
                ) : (
                  <p data-no-translate className="mt-1 text-sm leading-6 text-muted-foreground">
                    {sentenceArabic}
                  </p>
                ))}
            </div>
          )}
        </ReviewCard>
      }
      tools={
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-1">
            {options.map((opt) => {
              const isPicked = selected === opt;
              const isTarget = opt === wordEnglish;
              return (
                <button
                  key={opt}
                  type="button"
                  dir="ltr"
                  onClick={() => handleSelect(opt)}
                  disabled={done}
                  className={cn(
                    "flex min-h-16 items-center justify-center gap-2 px-3 py-2 font-english text-xl font-bold max-[359px]:px-2 max-[359px]:text-base",
                    // On a phone the answered question gives its room to the ratings.
                    done && !isTarget && !isPicked && "max-lg:hidden",
                    done && (isTarget || isPicked) && (selected === wordEnglish || selected === null) && "max-lg:col-span-2",
                    quizOptionClass({ answered: done, isAnswer: isTarget, isPicked }),
                  )}
                >
                  {opt}
                  {done && isTarget && <Check className="h-5 w-5 shrink-0" aria-hidden />}
                  {done && isPicked && !isTarget && <X className="h-5 w-5 shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
          {tools}
        </>
      }
      details={details}
      action={action}
    />
  );
};
