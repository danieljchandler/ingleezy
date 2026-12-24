import { describe, expect, it } from "vitest";
import {
  alignLiteral,
  arabicKey,
  englishWords,
  meaningOptions,
  momentSpan,
  pickClipWords,
  sameWord,
  splitAtWord,
  type ClipVideo,
  type ClipWord,
} from "./wordClips";

const line = (english: string, literal: string, arabic = "", startMs = 0, endMs = 4000) => ({
  id: english,
  english,
  literal,
  arabic,
  startMs,
  endMs,
  tokens: [],
});

const clip = (id: string, lines: unknown[], over: Partial<ClipVideo> = {}): ClipVideo => ({
  id,
  title: id,
  platform: "youtube",
  embed_url: null,
  source_url: null,
  cefr_level: "A2",
  transcript_lines: lines,
  vocabulary: [],
  ...over,
});

const words = (videos: ClipVideo[], opts?: Parameters<typeof pickClipWords>[1]) =>
  pickClipWords(videos, opts).map((w) => w.word);

describe("sameWord", () => {
  it.each([
    ["story", "stories"],
    ["watch", "watches"],
    ["run", "running"],
    ["drive", "driving"],
    ["Tired", "tired"],
    ["walk", "walked"],
  ])("%s and %s are one word", (a, b) => expect(sameWord(a, b)).toBe(true));

  it.each([
    ["car", "care"],
    ["car", "cares"],
    ["car", "cared"],
    ["hop", "hoping"],
    ["pass", "pas"],
  ])("%s and %s are not", (a, b) => expect(sameWord(a, b)).toBe(false));
});

describe("alignLiteral", () => {
  it("lays the word-for-word line beside the English", () => {
    expect([...alignLiteral("Honestly, that was rough.", "بصراحة، ذلك كان صعب")]).toEqual([
      [0, "بصراحة"],
      [1, "ذلك"],
      [2, "كان"],
      [3, "صعب"],
    ]);
  });

  it("knows Arabic writes the article onto its noun", () => {
    const aligned = alignLiteral("The traffic never stopped", "الزحمة أبداً توقفت");
    expect(aligned.get(1)).toBe("الزحمة");
    expect(aligned.get(3)).toBe("توقفت");
  });

  it("gives up when the two do not have the same number of words", () => {
    expect(alignLiteral("I woke up early", "استيقظت مبكراً").size).toBe(0);
    expect(alignLiteral("Early", null).size).toBe(0);
  });
});

describe("momentSpan", () => {
  it("plays a line of ordinary length as it is", () => {
    expect(momentSpan(1000, 5000, 0, 4)).toEqual({ startMs: 1000, endMs: 5000 });
  });

  it("gives a short line room on both sides, but never starts before the clip", () => {
    expect(momentSpan(5000, 6000, 0, 1)).toEqual({ startMs: 4000, endMs: 7000 });
    expect(momentSpan(0, 1000, 0, 1)).toEqual({ startMs: 0, endMs: 3000 });
  });

  it("cuts a long line to eight seconds around the word", () => {
    expect(momentSpan(0, 12000, 0, 10)).toEqual({ startMs: 0, endMs: 8000 });
    expect(momentSpan(0, 12000, 9, 10)).toEqual({ startMs: 4000, endMs: 12000 });
  });

  it("refuses a line too long to know where the word is, or with no length", () => {
    expect(momentSpan(0, 13000, 0, 10)).toBeNull();
    expect(momentSpan(500, 500, 0, 1)).toBeNull();
  });
});

describe("pickClipWords: which meaning to believe", () => {
  it("believes two lines that agree", () => {
    const picked = pickClipWords([
      clip("a", [line("Honestly, that was rough.", "بصراحة ذلك كان صعب")]),
      clip("b", [line("A rough week.", "صعب أسبوع")]),
    ]);
    const rough = picked.find((w) => w.word === "rough")!;
    expect(rough.meaning).toBe("صعب");
    expect(rough.moments.map((m) => m.videoId)).toEqual(["a", "b"]);
  });

  it("believes one short line whose natural translation uses the same word", () => {
    expect(words([clip("a", [line("Honestly, that was rough.", "بصراحة ذلك كان صعب", "بصراحة، كان صعب.")])])).toEqual([
      "honestly",
      "rough",
    ]);
  });

  it("does not believe one line nothing backs up", () => {
    expect(words([clip("a", [line("Honestly, that was rough.", "بصراحة ذلك كان صعب", "تعبت وايد")])])).toEqual([]);
  });

  it("drops a word whose lines disagree", () => {
    expect(
      words([
        clip("a", [line("Run fast", "اركض بسرعة", "اركض سريع")]),
        clip("b", [line("Run it", "شغّل هذا", "شغّل الجهاز")]),
      ]),
    ).not.toContain("run");
  });

  it("takes the clip's own word list over the word-for-word line", () => {
    const [word] = pickClipWords([
      clip("a", [line("We were stuck in traffic", "")], { vocabulary: [{ english: "traffic", arabic: "زحمة" }] }),
    ]);
    expect(word).toMatchObject({ word: "traffic", meaning: "زحمة" });
  });

  it("does not teach a listed meaning from a clip that may mean something else", () => {
    const [word] = pickClipWords([
      clip("a", [line("Meet me at the bank", "")], { vocabulary: [{ english: "bank", arabic: "بنك" }] }),
      clip("b", [line("The river bank is muddy", "", "ضفة النهر طينية")]),
      clip("c", [line("The bank closed", "", "البنك قفّل")]),
    ]);
    expect(word.moments.map((m) => m.videoId)).toEqual(["a", "c"]);
  });
});

describe("pickClipWords: which words", () => {
  const agreed = (word: string, arabic: string, ids: string[], over: Partial<ClipVideo> = {}) =>
    ids.map((id) => clip(id, [line(`Very ${word}`, `جداً ${arabic}`)], over));

  it("leaves out common words, names, short words and numbers", () => {
    const lines = [line("Then Sarah was so sad on 5", "ثم سارة كان جداً حزين في ٥"), line("Sad Sarah", "حزينة سارة")];
    const picked = words([clip("a", lines, { vocabulary: [{ english: "sad", arabic: "حزين" }, { english: "sarah", arabic: "سارة" }] })]);
    expect(picked).toEqual(["sad"]);
  });

  it("leaves out words the learner saved, in any form", () => {
    const videos = [...agreed("tired", "تعبان", ["a", "b"]), ...agreed("driving", "يسوق", ["c", "d"])];
    expect(words(videos, { savedWords: ["drive", "Tired"] })).toEqual([]);
    expect(words(videos, { savedWords: ["tired of it"] })).toContain("tired");
  });

  it("files the forms of a word together, one moment per clip, three at most", () => {
    const videos = ["a", "b", "c", "d"].map((id) =>
      clip(id, [line("Good stories", "جيدة قصص"), line("Nice stories", "حلوة قصص")]),
    );
    const picked = pickClipWords([...videos, clip("e", [line("Good story", "جيدة قصة")])]);
    const story = picked.find((w) => w.word === "story")!;
    expect(story.meaning).toBe("قصص");
    expect(story.moments.map((m) => m.videoId)).toEqual(["a", "b", "c"]);
    expect(story.moments[0].surface).toBe("stories");
  });

  it("puts words near the learner's level first, then the most heard", () => {
    const videos = [
      ...agreed("negotiate", "يفاوض", ["a", "b", "c", "d"], { cefr_level: "C1" }),
      ...agreed("happy", "سعيد", ["e", "f"], { cefr_level: "A2" }),
      ...agreed("hungry", "جوعان", ["g", "h", "i"], { cefr_level: "A1" }),
    ];
    expect(words(videos, { level: "A2" })).toEqual(["hungry", "happy", "negotiate"]);
    expect(words(videos)[0]).toBe("negotiate");
  });

  it("ignores Arabic clips, text on the screen and lines with no timing", () => {
    const vocabulary = [{ english: "tired", arabic: "تعبان" }];
    expect(
      words([
        clip("a", [{ id: "1", arabic: "تعبان", translation: "tired", startMs: 0, endMs: 3000 }], { vocabulary }),
        clip("b", [{ ...line("So tired", ""), source: "on_screen" }], { vocabulary }),
        clip("c", [{ ...line("So tired", ""), endMs: undefined }], { vocabulary }),
        clip("d", null as unknown as unknown[], { vocabulary: null }),
      ]),
    ).toEqual([]);
  });
});

describe("the check", () => {
  const word = (w: string, meaning: string): ClipWord => ({ word: w, meaning, moments: [] });

  it("offers the meaning and two others, never two that read the same", () => {
    const pool = [word("house", "البيت"), word("home", "بيت"), word("tired", "تعبان"), word("rough", "صعب")];
    const options = meaningOptions(pool, 0);
    expect([...options].sort()).toEqual(["البيت", "تعبان", "صعب"].sort());
  });

  it("does not always put the answer in the same place", () => {
    const pool = ["تعبان", "صعب", "زحمة", "سعيد"].map((m, i) => word(`w${i}`, m));
    expect(new Set(pool.map((w, i) => meaningOptions(pool, i).indexOf(w.meaning))).size).toBeGreaterThan(1);
  });

  it("cuts the line round the word", () => {
    expect(splitAtWord("Honestly, that was rough.", "rough")).toEqual(["Honestly, that was ", "rough", "."]);
    expect(splitAtWord("No such word", "rough")).toEqual(["No such word", "", ""]);
  });
});

describe("reading text", () => {
  it("splits English into words and folds Arabic spellings", () => {
    expect(englishWords("Don’t — it's a well-known 5 o'clock")).toEqual(["Don't", "it's", "a", "well-known", "5", "o'clock"]);
    expect(arabicKey("السَّيّارة")).toBe(arabicKey("سياره"));
  });
});
