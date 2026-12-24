import { describe, expect, it } from "vitest";
import { markDictation } from "./dictation";

const wrong = (sentence: string, typed: string) =>
  markDictation(sentence, typed).words.filter((w) => !w.right).map((w) => w.word);

describe("markDictation", () => {
  it("forgives capitals, spaces and punctuation, inside the sentence too", () => {
    expect(markDictation("Well, I don't know.", "  well i   DON’T know ").correct).toBe(true);
    expect(markDictation("Wait — come here!", "wait come here").correct).toBe(true);
  });

  it("does not forgive spelling", () => {
    expect(markDictation("How are you", "how are yo")).toMatchObject({ correct: false, extra: ["yo"] });
    expect(wrong("How are you", "how are yo")).toEqual(["you"]);
  });

  it("marks only the word that was missed, not everything after it", () => {
    expect(wrong("I went to the market yesterday.", "I went to market yesterday")).toEqual(["the"]);
    expect(wrong("the cat saw the dog", "cat saw the dog")).toEqual(["the"]);
  });

  it("lists words that were never said", () => {
    expect(markDictation("I like tea", "I really like tea")).toMatchObject({ correct: false, extra: ["really"] });
  });

  it("marks everything when nothing was typed", () => {
    expect(markDictation("I like tea", " ")).toMatchObject({ correct: false, extra: [] });
    expect(wrong("I like tea", "")).toHaveLength(3);
  });
});
