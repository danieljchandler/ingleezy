import { describe, expect, it } from "vitest";
import {
  CHOICE_COUNT,
  holdsProduction,
  isGradedFormat,
  isSpokenFormat,
  LADDER_THRESHOLDS,
  phraseDirection,
  pickQuizFormat,
  QUIZ_STEP_COUNT,
  rungForMemory,
} from "./quizLadder";

describe("rungForMemory", () => {
  it("starts recognition on step 1 for unseen or sub-threshold cards", () => {
    expect(rungForMemory({ stability: 0, repetitions: 0 }, "recognition").step).toBe(1);
    expect(rungForMemory({ stability: 5, repetitions: 0 }, "recognition").step).toBe(1);
    expect(rungForMemory({ stability: 0.5, repetitions: 1 }, "recognition").step).toBe(1);
  });

  it("climbs recognition steps 1..6 as stability crosses thresholds", () => {
    expect(rungForMemory({ stability: 1, repetitions: 1 }, "recognition").step).toBe(2);
    expect(rungForMemory({ stability: 4, repetitions: 2 }, "recognition").step).toBe(3);
    expect(rungForMemory({ stability: 8, repetitions: 3 }, "recognition").step).toBe(4);
    expect(rungForMemory({ stability: 16, repetitions: 4 }, "recognition").step).toBe(5);
    expect(rungForMemory({ stability: 30, repetitions: 5 }, "recognition").step).toBe(6);
    expect(QUIZ_STEP_COUNT).toBe(10);
  });

  it("climbs production steps 7..10", () => {
    expect(rungForMemory({ stability: 1, repetitions: 1 }, "production").step).toBe(7);
    expect(rungForMemory({ stability: 14, repetitions: 2 }, "production").step).toBe(8);
    expect(rungForMemory({ stability: 30, repetitions: 3 }, "production").step).toBe(9);
    expect(rungForMemory({ stability: 60, repetitions: 4 }, "production").step).toBe(10);
  });
});

describe("pickQuizFormat", () => {
  const full = {
    hasSentence: true,
    hasImage: true,
    distractors: CHOICE_COUNT,
    imageDistractors: CHOICE_COUNT,
    hasReply: true,
    hasReplyLine: true,
    hasStoryLine: true,
    canSpeak: true,
  };

  it("falls back cleanly when material or mic is missing", () => {
    expect(pickQuizFormat({ stability: 0, repetitions: 0 }, "recognition", { ...full, hasSentence: false })).toBe("meaning");
    expect(pickQuizFormat({ stability: 2, repetitions: 1 }, "recognition", { ...full, hasSentence: false })).toBe("listen");
    expect(pickQuizFormat({ stability: 5, repetitions: 2 }, "recognition", { ...full, hasImage: false })).toBe("listen");
    expect(pickQuizFormat({ stability: 35, repetitions: 5 }, "recognition", { ...full, hasReply: false })).toBe("word-choice");
    expect(pickQuizFormat({ stability: 0, repetitions: 0 }, "recognition", { ...full, distractors: 1 })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 5, repetitions: 1 }, "production", { ...full, canSpeak: false })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", { ...full, canSpeak: false })).toBe("story-choice");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", { ...full, hasStoryLine: false, hasReplyLine: false, hasSentence: false })).toBe("speak");
  });

  it("identifies graded/spoken formats and production holds", () => {
    expect(isGradedFormat("flashcard")).toBe(false);
    expect(isGradedFormat("cloze")).toBe(true);
    expect(isSpokenFormat("speak")).toBe(true);
    expect(isSpokenFormat("listen")).toBe(false);
    expect(holdsProduction(LADDER_THRESHOLDS.pictureDays - 0.1)).toBe(true);
    expect(holdsProduction(LADDER_THRESHOLDS.pictureDays)).toBe(false);
    expect(phraseDirection(2)).toBe("recognition");
    expect(phraseDirection(LADDER_THRESHOLDS.pictureDays)).toBe("production");
    expect(holdsProduction(Number.NaN)).toBe(true);
    expect(isSpokenFormat("speak-sentence")).toBe(true);
    expect(isSpokenFormat("speak-reply")).toBe(true);
    expect(isSpokenFormat("story-gap")).toBe(true);
  });

  it("covers all remaining ladder format branches", () => {
    const full = {
      hasSentence: true,
      hasImage: true,
      distractors: CHOICE_COUNT,
      imageDistractors: CHOICE_COUNT,
      hasReply: true,
      hasReplyLine: true,
      hasStoryLine: true,
      canSpeak: true,
    };
    expect(rungForMemory({ stability: Number.NaN, repetitions: 1 }, "recognition").step).toBe(1);
    expect(pickQuizFormat({ stability: 2, repetitions: 1 }, "recognition", { ...full, hasSentence: true })).toBe("cloze");
    expect(pickQuizFormat({ stability: 5, repetitions: 2 }, "recognition", full)).toBe("picture-choice");
    expect(pickQuizFormat({ stability: 5, repetitions: 2 }, "recognition", { ...full, hasImage: false, distractors: 1 })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 9, repetitions: 3 }, "recognition", full)).toBe("listen");
    expect(pickQuizFormat({ stability: 9, repetitions: 3 }, "recognition", { ...full, distractors: 1 })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 20, repetitions: 4 }, "recognition", full)).toBe("word-choice");
    expect(pickQuizFormat({ stability: 20, repetitions: 4 }, "recognition", { ...full, distractors: 1 })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 35, repetitions: 5 }, "recognition", full)).toBe("reply-choice");
    expect(pickQuizFormat({ stability: 35, repetitions: 5 }, "recognition", { ...full, hasReply: false, distractors: 1 })).toBe("flashcard");

    expect(pickQuizFormat({ stability: 2, repetitions: 1 }, "production", full)).toBe("speak");
    expect(pickQuizFormat({ stability: 16, repetitions: 2 }, "production", full)).toBe("speak-sentence");
    expect(pickQuizFormat({ stability: 16, repetitions: 2 }, "production", { ...full, hasSentence: false })).toBe("speak");
    expect(pickQuizFormat({ stability: 16, repetitions: 2 }, "production", { ...full, canSpeak: false })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 35, repetitions: 3 }, "production", full)).toBe("speak-reply");
    expect(pickQuizFormat({ stability: 35, repetitions: 3 }, "production", { ...full, hasReplyLine: false })).toBe("speak-sentence");
    expect(pickQuizFormat({ stability: 35, repetitions: 3 }, "production", { ...full, hasReplyLine: false, hasSentence: false })).toBe("speak");
    expect(pickQuizFormat({ stability: 35, repetitions: 3 }, "production", { ...full, canSpeak: false })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", full)).toBe("story-gap");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", { ...full, canSpeak: false, distractors: 1 })).toBe("flashcard");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", { ...full, hasStoryLine: false })).toBe("speak-reply");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", { ...full, hasStoryLine: false, hasReplyLine: false })).toBe("speak-sentence");
    expect(pickQuizFormat({ stability: 70, repetitions: 4 }, "production", { ...full, hasStoryLine: false, canSpeak: false })).toBe("flashcard");
  });
});
