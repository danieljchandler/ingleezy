/**
 * The question ladder: which kind of question a due card is asked as, read
 * off the card's own memory state.
 *
 * Adapted for Arabic speakers learning English:
 *   step 1  نظرة أولى      English sentence gap, 4 English options, Arabic meaning shown
 *   step 2  أكمل الفراغ    same English gap, no hint
 *   step 3  اختر الصورة    English word seen & heard -> 4 pictures
 *   step 4  استمع          English audio alone -> pick Arabic meaning
 *   step 5  اختر الكلمة    picture (or Arabic meaning) -> 4 English words with audio
 *   step 6  أجب عن الجملة  English dialogue prompt -> pick English reply using the word
 *   step 7  انطقها         picture (or Arabic meaning) -> say English word
 *   step 8  انطق الجملة    Arabic sentence -> say English sentence
 *   step 9  انطق الرد      English dialogue prompt -> say English reply using the word
 *   step 10 في قصة         two-sentence English passage muted -> say English word
 */

export type QuizDirection = "recognition" | "production";

export type QuizFormat =
  | "cloze-hint"
  | "cloze"
  | "meaning"
  | "picture-choice"
  | "listen"
  | "word-choice"
  | "reply-choice"
  | "speak"
  | "speak-sentence"
  | "speak-reply"
  | "story-gap"
  | "story-choice"
  | "flashcard";

export interface QuizMemory {
  stability: number;
  repetitions: number;
}

export interface QuizMaterial {
  hasSentence: boolean;
  hasImage?: boolean;
  distractors: number;
  imageDistractors?: number;
  hasReply?: boolean;
  hasReplyLine?: boolean;
  hasStoryLine?: boolean;
  canSpeak: boolean;
}

export interface QuizRung {
  step: number;
  label: string;
  format: QuizFormat;
}

export const QUIZ_STEP_COUNT = 10;
export const CHOICE_COUNT = 4;

export const LADDER_THRESHOLDS = {
  firstLookDays: 1,
  gapDays: 4,
  pictureDays: 8,
  hearDays: 16,
  wordDays: 30,
  sentenceDays: 14,
  replyDays: 30,
  storyDays: 60,
} as const;

const RUNGS: Record<number, Omit<QuizRung, "step">> = {
  1: { label: "نظرة أولى", format: "cloze-hint" },
  2: { label: "أكمل الفراغ", format: "cloze" },
  3: { label: "اختر الصورة", format: "picture-choice" },
  4: { label: "استمع", format: "listen" },
  5: { label: "اختر الكلمة", format: "word-choice" },
  6: { label: "أجب عن الجملة", format: "reply-choice" },
  7: { label: "انطقها", format: "speak" },
  8: { label: "انطق الجملة", format: "speak-sentence" },
  9: { label: "انطق الرد", format: "speak-reply" },
  10: { label: "في قصة", format: "story-gap" },
};

function rung(step: number): QuizRung {
  return { step, ...RUNGS[step] };
}

export function rungForMemory(memory: QuizMemory, direction: QuizDirection): QuizRung {
  const stability = Number.isFinite(memory.stability) ? Math.max(0, memory.stability) : 0;
  if (direction === "production") {
    if (stability >= LADDER_THRESHOLDS.storyDays) return rung(10);
    if (stability >= LADDER_THRESHOLDS.replyDays) return rung(9);
    return rung(stability >= LADDER_THRESHOLDS.sentenceDays ? 8 : 7);
  }
  if (memory.repetitions <= 0 || stability < LADDER_THRESHOLDS.firstLookDays) return rung(1);
  if (stability < LADDER_THRESHOLDS.gapDays) return rung(2);
  if (stability < LADDER_THRESHOLDS.pictureDays) return rung(3);
  if (stability < LADDER_THRESHOLDS.hearDays) return rung(4);
  if (stability < LADDER_THRESHOLDS.wordDays) return rung(5);
  return rung(6);
}

export function pickQuizFormat(
  memory: QuizMemory,
  direction: QuizDirection,
  material: QuizMaterial,
): QuizFormat {
  const { format } = rungForMemory(memory, direction);
  const canChoose = material.distractors >= CHOICE_COUNT - 1;
  const canPicture = !!material.hasImage && (material.imageDistractors ?? 0) >= CHOICE_COUNT - 1;

  switch (format) {
    case "cloze-hint":
    case "cloze":
      if (!canChoose) return "flashcard";
      if (material.hasSentence) return format;
      return format === "cloze-hint" ? "meaning" : "listen";
    case "picture-choice":
      if (canPicture) return "picture-choice";
      return canChoose ? "listen" : "flashcard";
    case "listen":
      return canChoose ? "listen" : "flashcard";
    case "word-choice":
      return canChoose ? "word-choice" : "flashcard";
    case "reply-choice":
      if (material.hasReply) return "reply-choice";
      return canChoose ? "word-choice" : "flashcard";
    case "speak":
      return material.canSpeak ? "speak" : "flashcard";
    case "speak-sentence":
      if (!material.canSpeak) return "flashcard";
      return material.hasSentence ? "speak-sentence" : "speak";
    case "speak-reply":
      if (!material.canSpeak) return "flashcard";
      if (material.hasReplyLine) return "speak-reply";
      return material.hasSentence ? "speak-sentence" : "speak";
    case "story-gap":
      if (material.hasStoryLine) {
        if (material.canSpeak) return "story-gap";
        return canChoose ? "story-choice" : "flashcard";
      }
      if (!material.canSpeak) return "flashcard";
      if (material.hasReplyLine) return "speak-reply";
      return material.hasSentence ? "speak-sentence" : "speak";
    default:
      return "flashcard";
  }
}

export function holdsProduction(recognitionStability: number): boolean {
  const stability = Number.isFinite(recognitionStability) ? recognitionStability : 0;
  return stability < LADDER_THRESHOLDS.pictureDays;
}

export function phraseDirection(stability: number): QuizDirection {
  return stability >= LADDER_THRESHOLDS.pictureDays ? "production" : "recognition";
}

export function isGradedFormat(format: QuizFormat): boolean {
  return format !== "flashcard";
}

export function isSpokenFormat(format: QuizFormat): boolean {
  return format === "speak" || format === "speak-sentence" || format === "speak-reply" || format === "story-gap";
}
