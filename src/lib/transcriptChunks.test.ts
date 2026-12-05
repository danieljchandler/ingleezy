import { describe, expect, it } from "vitest";
import { chunkText, cleanWord, compoundRuns, lineWords, MAX_CHUNK_WORDS, multiWordEntries } from "./transcriptChunks";

describe("transcriptChunks", () => {
  it("splits a line into words, dropping bare punctuation", () => {
    expect(lineWords("Well, I'm about to — go!")).toEqual(["Well,", "I'm", "about", "to", "go!"]);
    expect(lineWords(undefined)).toEqual([]);
    expect(cleanWord("“hello,”")).toBe("hello");
  });

  it("builds the phrase between two picks in either order, trimming only the outer punctuation", () => {
    const words = lineWords("Well, on the other hand, it's fine.");
    expect(chunkText(words, 1, 4)).toBe("on the other hand");
    expect(chunkText(words, 4, 1)).toBe("on the other hand");
    expect(chunkText(words, 0, 2)).toBe("Well, on the");
  });

  it("refuses an out-of-range pick or a run that is really a sentence", () => {
    const words = Array.from({ length: MAX_CHUNK_WORDS + 2 }, (_, i) => `w${i}`);
    expect(chunkText(words, -1, 2)).toBeNull();
    expect(chunkText(words, 0, words.length)).toBeNull();
    expect(chunkText(words, 0, MAX_CHUNK_WORDS)).toBeNull();
    expect(chunkText(words, 0, MAX_CHUNK_WORDS - 1)).not.toBeNull();
  });

  it("reads reviewer-marked compounds out of tokens", () => {
    const runs = compoundRuns([
      { id: "1", surface: "by", gloss: "بالمناسبة" },
      { id: "2", surface: "the", compoundRef: "by" },
      { id: "3", surface: "way", gloss: "(→ by)" },
      { id: "4", surface: "hello" },
      { id: "5", surface: "kind", gloss: "(→ legacy)" },
      { id: "6", surface: "of", compoundRef: "kind" },
    ]);
    // A legacy "(→ …)" gloss marks a continuation too, so "kind of" hangs off "hello".
    expect(runs).toEqual([
      { text: "by the way", gloss: "بالمناسبة" },
      { text: "hello kind of", gloss: null },
    ]);
    expect(compoundRuns(null)).toEqual([]);
  });

  it("flags multi-word entries as chunks", () => {
    expect(multiWordEntries([{ english: "run" }, { english: "give up" }])).toEqual([{ english: "give up" }]);
  });
});
