import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { QuizBossBanner } from "@/components/review/QuizBossBanner";
import { QuizChoiceCard } from "@/components/review/QuizChoiceCard";
import { QuizOptionsCard, type QuizOption } from "@/components/review/QuizOptionsCard";
import { QuizRungBadge } from "@/components/review/QuizRungBadge";
import { QuizSpeakCard } from "@/components/review/QuizSpeakCard";
import { ReviewClozeCard } from "@/components/review/ReviewClozeCard";
import type { QuizPoolEntry } from "@/hooks/useReviewQuizPool";
import { BOSS_MEMORY, type BossInfo } from "@/lib/quizBossCard";
import { otherEnglishWords, otherMeanings, seededShuffle } from "@/lib/quizDistractors";
import {
  englishSentenceHasWord,
  gradeQuizAnswer,
  isCorrectRating,
  type QuizOutcome,
} from "@/lib/quizGrading";
import {
  CHOICE_COUNT,
  pickQuizFormat,
  rungForMemory,
  type QuizDirection,
  type QuizFormat,
  type QuizMaterial,
  type QuizMemory,
} from "@/lib/quizLadder";
import type { Rating } from "@/lib/spacedRepetition";

export interface QuizItem {
  id: string;
  arabic: string;
  english: string;
  transliteration?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  sentence?: { english: string; arabic?: string | null; audioUrl?: string | null } | null;
  dialect?: string | null;
  direction: QuizDirection;
  memory: QuizMemory;
  boss?: BossInfo | null;
}

export interface QuizGraded {
  rating: Rating;
  correct: boolean;
  format: QuizFormat;
  step: number;
  askedStep: number;
  item: QuizItem;
}

interface QuizCardFrameProps {
  item: QuizItem;
  pool: ReadonlyArray<QuizPoolEntry>;
  ready?: boolean;
  onGraded: (graded: QuizGraded) => void;
  renderFlashcard: () => ReactNode;
  combo?: number;
}

function canRecordAudio(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined"
  );
}

/**
 * Selects the appropriate ladder question format for a due card, renders it,
 * grades the response into an FSRS rating, and falls back to the flashcard
 * whenever material or speech hardware is unavailable.
 */
export const QuizCardFrame = ({
  item,
  pool,
  ready = true,
  onGraded,
  renderFlashcard,
  combo = 0,
}: QuizCardFrameProps) => {
  const [pending, setPending] = useState<QuizOutcome | null>(null);
  const [hookOpen, setHookOpen] = useState(false);
  const [speakUnavailable, setSpeakUnavailable] = useState(false);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    setPending(null);
    setHookOpen(false);
    setSpeakUnavailable(false);
  }, [item.id, item.direction, item.boss?.lapses]);

  const cardRung = useMemo(
    () => rungForMemory(item.memory, item.direction),
    [item.memory, item.direction],
  );
  const effectiveMemory = item.boss ? BOSS_MEMORY : item.memory;
  const effectiveDirection: QuizDirection = item.boss ? "recognition" : item.direction;
  const askedRung = useMemo(
    () => rungForMemory(effectiveMemory, effectiveDirection),
    [effectiveMemory, effectiveDirection],
  );

  const meanings = useMemo(() => otherMeanings(pool, item), [pool, item]);
  const englishWords = useMemo(() => otherEnglishWords(pool, item), [pool, item]);

  const imageDistractorPool = useMemo(() => {
    const seen = new Set<string>([item.english.trim().toLowerCase()]);
    return pool.filter((entry) => {
      if (!entry.imageUrl) return false;
      const key = entry.english.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [pool, item.english]);

  const wordChoiceDistractors = useMemo(() => {
    const seen = new Set<string>([item.english.trim().toLowerCase()]);
    return pool.filter((entry) => {
      const key = entry.english.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [pool, item.english]);

  const hasSentence = useMemo(
    () => !!item.sentence?.english && englishSentenceHasWord(item.sentence.english, item.english),
    [item.sentence?.english, item.english],
  );

  const format = useMemo(() => {
    const usesEnglishDistractors =
      askedRung.format === "cloze-hint" ||
      askedRung.format === "cloze" ||
      askedRung.format === "word-choice";
    const material: QuizMaterial = {
      hasSentence,
      hasImage: !!item.imageUrl,
      distractors: usesEnglishDistractors ? englishWords.length : meanings.length,
      imageDistractors: imageDistractorPool.length,
      canSpeak: !speakUnavailable && canRecordAudio(),
    };
    return pickQuizFormat(effectiveMemory, effectiveDirection, material);
  }, [
    askedRung.format,
    hasSentence,
    item.imageUrl,
    englishWords.length,
    meanings.length,
    imageDistractorPool.length,
    speakUnavailable,
    effectiveMemory,
    effectiveDirection,
  ]);

  const optionItems = useMemo<{ options: QuizOption[]; answerKey: string }>(() => {
    const answerKey = `ans:${item.id}`;
    const answerOpt: QuizOption = {
      key: answerKey,
      english: item.english,
      arabic: item.arabic,
      transliteration: item.transliteration,
      imageUrl: item.imageUrl,
      audioUrl: item.audioUrl,
    };

    const source = format === "picture-choice" ? imageDistractorPool : wordChoiceDistractors;
    const picks = seededShuffle(source, `${item.id}:${format}:opts`)
      .slice(0, CHOICE_COUNT - 1)
      .map((entry, idx) => ({
        key: `dist:${idx}:${entry.english}`,
        english: entry.english,
        arabic: entry.arabic,
        imageUrl: entry.imageUrl,
        audioUrl: entry.audioUrl,
      }));
    return {
      options: seededShuffle([answerOpt, ...picks], `${item.id}:${format}:order`),
      answerKey,
    };
  }, [item, format, imageDistractorPool, wordChoiceDistractors]);

  if (!ready) {
    return <LoadingPanel variant="inline" statusOverride="جارٍ تجهيز السؤال..." />;
  }

  if (format === "flashcard") {
    return <>{renderFlashcard()}</>;
  }

  const submitPending = () => {
    if (!pending) return;
    const rating = gradeQuizAnswer(pending);
    setPending(null);
    setHookOpen(false);
    setSpeakUnavailable(false);
    setTurn((t) => t + 1);
    onGraded({
      rating,
      correct: isCorrectRating(rating),
      format,
      step: cardRung.step,
      askedStep: askedRung.step,
      item,
    });
  };

  const detail = <QuizRungBadge step={askedRung.step} label={askedRung.label} combo={combo} />;
  // The space is held before the answer too, so the options do not move under
  // the finger that is about to pick one.
  const action = pending ? (
    <Button onClick={submitPending} className="h-14 w-full text-base">
      متابعة
    </Button>
  ) : (
    <div className="h-14" aria-hidden />
  );

  return (
    <div className="flex flex-1 flex-col lg:min-h-0">
      {item.boss && (
        <QuizBossBanner
          lapses={item.boss.lapses}
          mnemonic={item.boss.mnemonic}
          pictureUrl={item.boss.pictureUrl}
          answered={pending !== null}
          hookOpen={hookOpen}
          onOpenHook={() => setHookOpen(true)}
        />
      )}

      {(format === "cloze-hint" || format === "cloze") && item.sentence?.english && (
        <ReviewClozeCard
          key={`${item.id}-${item.direction}-${turn}`}
          seed={item.id}
          wordArabic={item.arabic}
          wordEnglish={item.english}
          sentenceText={item.sentence.english}
          sentenceArabic={item.sentence.arabic ?? null}
          sentenceAudioUrl={item.sentence.audioUrl ?? null}
          distractors={englishWords}
          hintArabic={format === "cloze-hint" ? item.arabic : undefined}
          detail={detail}
          action={action}
          onAnswered={(correct) => setPending({ kind: "choice", correct, hintUsed: hookOpen })}
        />
      )}

      {(format === "meaning" || format === "listen") && (
        <QuizChoiceCard
          key={`${item.id}-${item.direction}-${turn}`}
          format={format}
          id={item.id}
          english={item.english}
          arabic={item.arabic}
          transliteration={item.transliteration}
          audioUrl={item.audioUrl}
          pool={meanings}
          context={item.sentence}
          detail={detail}
          action={action}
          onAnswer={(ans) =>
            setPending({ kind: "choice", correct: ans.correct, hintUsed: ans.hintUsed || hookOpen })
          }
        />
      )}

      {(format === "picture-choice" || format === "word-choice") && (
        <QuizOptionsCard
          key={`${item.id}-${item.direction}-${turn}`}
          id={item.id}
          format={format}
          prompt={{
            english: item.english,
            arabic: item.arabic,
            imageUrl: item.imageUrl,
            audioUrl: item.audioUrl,
          }}
          options={optionItems.options}
          answerKey={optionItems.answerKey}
          detail={detail}
          action={action}
          onAnswer={(ans) =>
            setPending({ kind: "choice", correct: ans.correct, hintUsed: ans.hintUsed || hookOpen })
          }
        />
      )}

      {(format === "speak" || format === "speak-sentence") && (
        <QuizSpeakCard
          key={`${item.id}-${item.direction}-${turn}`}
          format={format}
          id={item.id}
          arabic={item.arabic}
          english={item.english}
          transliteration={item.transliteration}
          imageUrl={item.imageUrl}
          sentence={item.sentence}
          detail={detail}
          action={action}
          onResult={(res) => setPending({ ...res, hintUsed: res.hintUsed || hookOpen })}
          onUnavailable={() => setSpeakUnavailable(true)}
          onRetry={() => setPending(null)}
        />
      )}
    </div>
  );
};
