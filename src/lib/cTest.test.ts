import { describe, expect, it } from "vitest";
import {
  buildPassage, compareLevels, gapMatches, GAPS_PER_PASSAGE, LEVELS, outcomeOf, PASSAGES, scorePassage, shouldStop,
  type CLevel, type CTestPassage, type PassageScore,
} from "./cTest";

/** The passage as a reader who fills every gap would see it. */
const whole = ({ pieces, gaps }: CTestPassage) =>
  pieces.map((p) => ("text" in p ? p.text : p.before + gaps[p.gap].stem + gaps[p.gap].answer + p.after)).join("").trim();

const score = (level: CLevel, percent: number): PassageScore => ({ level, percent, correct: 0, total: 12, results: [] });

describe("buildPassage", () => {
  const built = buildPassage({ level: "A1", title: "", text: "Leave this sentence whole. Every other word (loses) some of London its ending." });

  it("leaves the first sentence whole and cuts every second word after it, keeping the larger half", () => {
    expect(built.gaps.map((g) => `${g.stem}|${g.answer}`)).toEqual(["Eve|ry", "wo|rd", "so|me", "end|ing"]);
    expect(built.pieces[0]).toEqual({ text: "Leave this sentence whole. " });
  });

  it("puts the passage back together exactly", () => {
    expect(whole(built)).toBe("Leave this sentence whole. Every other word (loses) some of London its ending.");
  });

  it("never cuts a name", () => {
    expect(built.gaps.map((g) => g.word)).not.toContain("London");
  });

  it("gives each of our passages a full set of gaps, easiest level first", () => {
    expect(PASSAGES.map((p) => p.level)).toEqual([...LEVELS]);
    for (const passage of PASSAGES) {
      const built = buildPassage(passage);
      const { gaps } = built;
      expect(gaps, passage.level).toHaveLength(GAPS_PER_PASSAGE);
      expect(whole(built)).toBe(passage.text);
      for (const word of Object.keys(passage.accept ?? {})) expect(gaps.map((g) => g.word)).toContain(word);
    }
  });
});

describe("gapMatches", () => {
  const gap = { stem: "ne", answer: "xt", word: "next", accepted: ["near"] };

  it.each(["xt", " XT ", "next", "ar", "near", "xt."])("accepts %j", (typed) => expect(gapMatches(gap, typed)).toBe(true));
  it.each(["", "  ", "x", "ext", "w"])("refuses %j", (typed) => expect(gapMatches(gap, typed)).toBe(false));
});

describe("scoring", () => {
  it("counts gaps left empty as wrong", () => {
    const passage = buildPassage(PASSAGES[0]);
    const half = scorePassage(passage, passage.gaps.slice(0, 6).map((g) => g.answer));
    expect(half).toMatchObject({ correct: 6, total: 12, percent: 50 });
    expect(shouldStop(half)).toBe(false);
    expect(shouldStop(scorePassage(passage, []))).toBe(true);
  });

  it("gives the last level passed before the first miss", () => {
    expect(outcomeOf([score("A1", 100), score("A2", 75), score("B1", 50), score("B2", 80), score("C1", 0)])).toEqual({ level: "A2", score: 61 });
    expect(outcomeOf([score("A1", 30)])).toEqual({ level: null, score: 6 });
    expect(outcomeOf(LEVELS.map((l) => score(l, 100)))).toEqual({ level: "C1", score: 100 });
  });
});

describe("compareLevels", () => {
  it.each([
    ["B2", "A2", "higher"],
    ["A2", "B1", "lower"],
    ["B1", "b1", "same"],
    ["C1", "C2", "same"],
    [null, "A1", "same"],
    [null, "B1", "lower"],
    ["B1", null, null],
    ["B1", "beginner", null],
  ] as const)("%s against %s is %s", (estimate, current, expected) => {
    expect(compareLevels(estimate, current)).toBe(expected);
  });
});
