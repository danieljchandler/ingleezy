import { describe, expect, it } from "vitest";
import {
  debriefPath,
  hasOpenCard,
  nextStep,
  pendingCard,
  quizRating,
  shadowClipFor,
  toWireMessages,
  wordsToReview,
  type ClipVideo,
  type DebriefItem,
  type QuizItem,
  type ShadowLine,
} from "./videoDebrief";

/**
 * The debrief's client logic: how the thread is told to the tutor, which card
 * a step owes the learner, and the clip a shadowing card plays. The daily
 * recap runs on the same functions, so these are its tests too.
 */

const quizItem = (english: string, over: Partial<QuizItem> = {}): QuizItem => ({
  id: `q-${english}`,
  english,
  arabic: `معنى ${english}`,
  source: "saved",
  options: [`معنى ${english}`, "شيء آخر"],
  answerIndex: 0,
  ...over,
});

const LINE: ShadowLine = { lineId: "l3", lineNumber: 3, english: "See you later!", translation: "أشوفك بعدين!", startMs: 2000, endMs: 4000 };

const VIDEO: ClipVideo = {
  title: "At the café",
  dialect: "Gulf",
  platform: "youtube",
  embed_url: "https://www.youtube.com/embed/abcdefghijk",
  source_url: "https://www.youtube.com/watch?v=abcdefghijk",
};

describe("toWireMessages", () => {
  it("tells the tutor both voices and every finished card, in order", () => {
    const items: DebriefItem[] = [
      { kind: "tutor", id: "1", step: "words", text: "Let's check your words.", streaming: false },
      { kind: "quiz", id: "2", step: "words", outcomes: [{ english: "tired", arabic: "تعبان", correct: false, chosen: "جوعان" }] },
      { kind: "learner", id: "3", step: "words", text: "I mixed them up" },
      { kind: "shadow", id: "4", step: "shadow", lineIndex: 0, outcome: { lineNumber: 3, english: "See you later!", score: 82, heard: "see you later" } },
    ];

    const wire = toWireMessages(items);

    expect(wire.map((m) => m.role)).toEqual(["assistant", "user", "user", "user"]);
    expect(wire[0].content).toBe("Let's check your words.");
    expect(wire[1].content).toContain("tired");
    expect(wire[2].content).toBe("I mixed them up");
    expect(wire[3].content).toContain("82/100");
  });

  it("says nothing of an unfinished card or an empty turn", () => {
    const items: DebriefItem[] = [
      { kind: "tutor", id: "1", step: "gist", text: "  ", streaming: false },
      { kind: "learner", id: "2", step: "gist", text: "" },
      { kind: "quiz", id: "3", step: "words" },
      { kind: "shadow", id: "4", step: "shadow", lineIndex: 0 },
    ];
    expect(toWireMessages(items)).toEqual([]);
  });
});

describe("pendingCard", () => {
  const plan = { quiz: [quizItem("tired")], shadow: [LINE, LINE] };

  it("puts the quiz after the words step's opening line, once", () => {
    expect(pendingCard("words", [], plan)).toEqual({ kind: "quiz" });
    const withQuiz: DebriefItem[] = [{ kind: "quiz", id: "q", step: "words" }];
    expect(pendingCard("words", withQuiz, plan)).toBeNull();
  });

  it("owes no quiz when there are no words to ask about", () => {
    expect(pendingCard("words", [], { quiz: [], shadow: [] })).toBeNull();
  });

  it("deals the shadowing lines one at a time", () => {
    expect(pendingCard("shadow", [], plan)).toEqual({ kind: "shadow", lineIndex: 0 });

    const firstOpen: DebriefItem[] = [{ kind: "shadow", id: "s1", step: "shadow", lineIndex: 0 }];
    expect(pendingCard("shadow", firstOpen, plan)).toBeNull();

    const firstDone: DebriefItem[] = [
      { kind: "shadow", id: "s1", step: "shadow", lineIndex: 0, outcome: { lineNumber: 3, english: "x", score: 50 } },
    ];
    expect(pendingCard("shadow", firstDone, plan)).toEqual({ kind: "shadow", lineIndex: 1 });

    const bothDone: DebriefItem[] = [
      ...firstDone,
      { kind: "shadow", id: "s2", step: "shadow", lineIndex: 1, outcome: { lineNumber: 5, english: "y", score: null } },
    ];
    expect(pendingCard("shadow", bothDone, plan)).toBeNull();
  });

  it("only counts cards from the step it is asked about", () => {
    const elsewhere: DebriefItem[] = [{ kind: "quiz", id: "q", step: "recap" }];
    expect(pendingCard("words", elsewhere, plan)).toEqual({ kind: "quiz" });
  });

  it("owes nothing on a talking step", () => {
    expect(pendingCard("gist", [], plan)).toBeNull();
  });
});

describe("nextStep", () => {
  const steps = ["gist", "words", "recap"] as const;

  it("walks the steps in order and stops after the last", () => {
    expect(nextStep(steps, "gist")).toBe("words");
    expect(nextStep(steps, "words")).toBe("recap");
    expect(nextStep(steps, "recap")).toBeNull();
  });

  it("has nothing after a step the session does not have", () => {
    expect(nextStep(["gist", "recap"], "words")).toBeNull();
  });
});

describe("hasOpenCard", () => {
  it("is true while a card waits for the learner", () => {
    expect(hasOpenCard<string>([{ kind: "quiz", id: "q", step: "words" }])).toBe(true);
    expect(hasOpenCard<string>([{ kind: "shadow", id: "s", step: "shadow", lineIndex: 0 }])).toBe(true);
  });

  it("is false once every card is done", () => {
    expect(
      hasOpenCard<string>([
        { kind: "quiz", id: "q", step: "words", outcomes: [] },
        { kind: "shadow", id: "s", step: "shadow", lineIndex: 0, outcome: { lineNumber: 1, english: "x", score: null } },
        { kind: "tutor", id: "t", step: "recap", text: "Bye", streaming: false },
      ]),
    ).toBe(false);
  });
});

describe("quizRating and debriefPath", () => {
  it("rates a right pick good and a wrong one again", () => {
    expect(quizRating(true)).toBe("good");
    expect(quizRating(false)).toBe("again");
  });

  it("puts the debrief under /debrief", () => {
    expect(debriefPath("v1")).toBe("/debrief/v1");
  });
});

describe("wordsToReview", () => {
  const quiz = [
    quizItem("tired", { vocabularyId: undefined, source: "key_vocab" }),
    quizItem("busy", { vocabularyId: "vocab-1" }),
    quizItem("late"),
  ];

  it("lists the missed words, saved ones first", () => {
    const missed = wordsToReview(quiz, [
      { english: "tired", arabic: "تعبان", correct: false },
      { english: "busy", arabic: "مشغول", correct: false },
      { english: "late", arabic: "متأخر", correct: true },
    ]);
    expect(missed.map((q) => q.english)).toEqual(["busy", "tired"]);
  });

  it("is empty before the quiz is done", () => {
    expect(wordsToReview(quiz, undefined)).toEqual([]);
  });
});

describe("shadowClipFor", () => {
  it("scores the line as English, from the video's audio when there is a file", () => {
    const clip = shadowClipFor(LINE, VIDEO, "https://cdn.test/clip.mp3");
    expect(clip).toMatchObject({
      source: "audio",
      audioUrl: "https://cdn.test/clip.mp3",
      text: "See you later!",
      translation: "أشوفك بعدين!",
      locale: "en-US",
      startSec: 2,
      endSec: 4,
      sourceTitle: "At the café",
    });
  });

  it("drives the YouTube player when there is no audio file", () => {
    expect(shadowClipFor(LINE, VIDEO, null)).toMatchObject({ source: "youtube", youtubeId: "abcdefghijk" });
  });

  it("cannot play a line from a non-YouTube video with no audio", () => {
    expect(shadowClipFor(LINE, { ...VIDEO, platform: "tiktok" }, null)).toBeNull();
  });

  it("cannot play without the video or without timing", () => {
    expect(shadowClipFor(LINE, null, "https://cdn.test/clip.mp3")).toBeNull();
    expect(shadowClipFor({ ...LINE, endMs: LINE.startMs }, VIDEO, "https://cdn.test/clip.mp3")).toBeNull();
  });
});
