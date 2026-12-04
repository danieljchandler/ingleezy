import type { QuizFormat } from "@/lib/quizLadder";

/**
 * "لماذا لا تناسب هذه؟" — on a wrong pick, one tap asks the AI tutor why
 * the picked option does not fit where the right English word/sentence does.
 */
export type WhyNotInput =
  | {
      format: "cloze-hint" | "cloze" | "story-choice";
      picked: string;
      answer: string;
      /** The answer's Arabic meaning. */
      meaning: string;
    }
  | {
      format: "meaning" | "listen" | "picture-choice";
      /** The English word asked about. */
      word: string;
      /** The Arabic meaning (or picture gloss) picked. */
      picked: string;
      /** The English word that picked meaning belongs to, if known. */
      pickedWord?: string | null;
      /** The target word's Arabic meaning. */
      meaning: string;
    }
  | {
      format: "word-choice";
      picked: string;
      pickedMeaning?: string | null;
      answer: string;
      meaning: string;
    }
  | {
      format: "reply-choice";
      line: string;
      picked: string;
      answer: string;
    };

export type WhyNotFormat = Extract<QuizFormat, WhyNotInput["format"]>;

export function whyNotQuestion(input: WhyNotInput): string {
  switch (input.format) {
    case "cloze-hint":
    case "cloze":
    case "story-choice": {
      const where = input.format === "story-choice" ? "الفقرة" : "الجملة";
      return (
        `في هذه ${where} اخترت «${input.picked}» في الفراغ، لكن الكلمة الصحيحة هي «${input.answer}» (${input.meaning}). ` +
        `لماذا لا تناسب «${input.picked}» هنا؟`
      );
    }
    case "meaning":
    case "listen":
    case "picture-choice": {
      const theirs = input.pickedWord ? ` (وهي معنى «${input.pickedWord}»)` : "";
      if (input.format === "listen") {
        return (
          `سمعت «${input.word}» واخترت «${input.picked}»${theirs}، لكنها تعني «${input.meaning}». ` +
          `كيف أميّز بينهما سماعاً؟`
        );
      }
      const what = input.format === "picture-choice" ? `صورة «${input.picked}»` : `«${input.picked}»`;
      return (
        `اخترت ${what}${theirs} للكلمة «${input.word}»، لكن «${input.word}» تعني «${input.meaning}». ` +
        `كيف أفرّق بينهما؟`
      );
    }
    case "word-choice": {
      const theirs = input.pickedMeaning ? ` (${input.pickedMeaning})` : "";
      return (
        `اخترت «${input.picked}»${theirs} للمعنى «${input.meaning}»، لكن الكلمة الصحيحة هي «${input.answer}». ` +
        `لماذا ليست «${input.picked}»؟`
      );
    }
    case "reply-choice":
      return (
        `قال أحدهم «${input.line}» وأجبت «${input.picked}»، لكن الرد الصحيح هو «${input.answer}». ` +
        `لماذا لا يناسب «${input.picked}» هنا؟`
      );
  }
}
