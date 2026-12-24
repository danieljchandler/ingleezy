import { describe, expect, it } from "vitest";
import {
  buildKnownTokenSet,
  comprehensionBand,
  comprehensionBarClass,
  comprehensionLabel,
  MIN_TOKENS,
  tokenizeEnglish,
  transcriptComprehension,
} from "./comprehension";

/**
 * The comprehension shelf's arithmetic. The stakes: this number tells a
 * learner whether a video is a comfortable read or a wall, so it must not be
 * inflated (function words already carry it upward by design) and must refuse
 * to guess when the transcript is too small to measure.
 */

const line = (english: string) => ({ english, arabic: "سطر مترجم إلى العربية" });

/** Enough repeats of one line to clear MIN_TOKENS. */
const repeat = (english: string, count: number) => Array.from({ length: count }, () => line(english));

describe("tokenizeEnglish", () => {
  it("drops punctuation, digits and Arabic, and lowers case", () => {
    expect(tokenizeEnglish("Hey, 3 Friends! يا صديقي")).toEqual(["hey", "friends"]);
  });

  it("opens contractions, so they're counts as they", () => {
    expect(tokenizeEnglish("They\u2019re sure Sam's dog won't bite, don't worry")).toEqual([
      "they", "sure", "sam", "dog", "will", "bite", "do", "worry",
    ]);
  });

  it("returns nothing for empty or non-English text", () => {
    expect(tokenizeEnglish("")).toEqual([]);
    expect(tokenizeEnglish("كلام عربي فقط")).toEqual([]);
  });
});

describe("buildKnownTokenSet", () => {
  it("contributes every meaningful word of a saved phrase, and not the everyday ones", () => {
    expect([...buildKnownTokenSet(["catch the early train"])]).toEqual(["catch", "early", "train"]);
  });

  it("skips null and empty entries", () => {
    expect(buildKnownTokenSet([null, undefined, ""]).size).toBe(0);
  });
});

describe("transcriptComprehension", () => {
  it("measures the English that is spoken, not its Arabic translation", () => {
    // The learner reads every Arabic word here; that says nothing about the English.
    const lines = repeat("volcano erupted overnight", 10).map((l) => ({ ...l, arabic: "انا في البيت" }));
    expect(transcriptComprehension(lines, new Set())!.coverage).toBe(0);
    expect(transcriptComprehension(lines, buildKnownTokenSet(["volcano"]))!.coverage).toBeCloseTo(1 / 3, 5);
  });

  it("counts saved words, in any regular form, and everyday words as known", () => {
    const known = buildKnownTokenSet(["run"]);
    const result = transcriptComprehension([...repeat("she runs and he is running", 4), line("volcano")], known)!;
    expect(result.totalTokens).toBe(25);
    expect(result.unknownTokens).toBe(1);
    expect(result.coverage).toBeCloseTo(24 / 25, 5);
  });

  it("refuses to score a transcript below the token floor", () => {
    expect(transcriptComprehension([line("just two")], new Set())).toBeNull();
    expect(transcriptComprehension(repeat("word", MIN_TOKENS), new Set())).not.toBeNull();
  });

  it("makes no claim about a clip spoken in Arabic", () => {
    const lines = Array.from({ length: 30 }, () => ({ arabic: "انا في البيت", translation: "I am at home" }));
    expect(transcriptComprehension(lines, new Set())).toBeNull();
  });

  it("returns null for a missing or empty transcript", () => {
    expect(transcriptComprehension(null, new Set())).toBeNull();
    expect(transcriptComprehension([], new Set())).toBeNull();
    expect(transcriptComprehension("not lines", new Set())).toBeNull();
  });

  it("skips malformed lines rather than crashing on them", () => {
    expect(transcriptComprehension([null, { english: 42 }, ...repeat("you and me", 10)], new Set())!.coverage).toBe(1);
  });
});

describe("the bands", () => {
  it("splits at the i+1 boundaries", () => {
    expect(comprehensionBand(0.95)).toBe("comfortable");
    expect(comprehensionBand(0.9)).toBe("comfortable");
    expect(comprehensionBand(0.89)).toBe("stretch");
    expect(comprehensionBand(0.7)).toBe("stretch");
    expect(comprehensionBand(0.69)).toBe("challenge");
  });

  it("gives every band a bar class and a label", () => {
    for (const band of ["comfortable", "stretch", "challenge"] as const) {
      expect(comprehensionBarClass(band)).toMatch(/^bg-/);
      expect(comprehensionLabel(band).length).toBeGreaterThan(0);
    }
  });
});
