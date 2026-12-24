import { describe, expect, it } from "vitest";
import {
  buildDrillCard,
  gapFor,
  groupDrillErrors,
  isRightAnswer,
  parseDrillExtras,
  parseDrillResults,
  type DrillError,
  type DrillErrorRow,
} from "../../supabase/functions/_shared/mistakeDrillCore";

/** The drill is made of the learner's own errors, and only a right written answer clears one. */

const row = (over: Partial<DrillErrorRow> = {}): DrillErrorRow => ({
  source: "writing",
  target_text: "I went to the market",
  produced_text: "I went to market",
  error_kind: "article",
  detail: { explanation: "نضع the قبل مكان نعرفه." },
  ...over,
});

const error = (over: Partial<DrillError> = {}): DrillError => ({
  target: "I went to the market",
  said: "I went to market",
  kind: "article",
  count: 1,
  why: null,
  ...over,
});

const extras = { meaning: "رحت السوق", situation: "تحكي عن يومك", why: "لأنه مكان معروف", distractor: "I went to a the market" };

describe("isRightAnswer", () => {
  it("forgives case, final punctuation and contractions, not spelling or a missing word", () => {
    expect(isRightAnswer("i do not know", "I don't know.")).toBe(true);
    expect(isRightAnswer("I’m here", "I am here")).toBe(true);
    expect(isRightAnswer("I went to market", "I went to the market")).toBe(false);
    expect(isRightAnswer("I dont knwo", "I don't know")).toBe(false);
    expect(isRightAnswer("  ", "?")).toBe(false);
  });

  it("holds case and punctuation when they were the mistake", () => {
    expect(isRightAnswer("i live in dubai", "I live in Dubai", "capitalization")).toBe(false);
    expect(isRightAnswer("I live in Dubai", "I live in Dubai", "capitalization")).toBe(true);
  });
});

describe("groupDrillErrors", () => {
  it("puts the most repeated first and keeps the reason and the learner's version", () => {
    const groups = groupDrillErrors([row({ target_text: "once" , produced_text: null }), row(), row()]);
    expect(groups.map((g) => [g.target, g.count])).toEqual([["I went to the market", 2], ["once", 1]]);
    expect(groups[0]).toMatchObject({ said: "I went to market", why: "نضع the قبل مكان نعرفه." });
  });

  it("leaves out what writing cannot put right: errors of pronunciation", () => {
    expect(
      groupDrillErrors([
        row({ source: "pronunciation", error_kind: "mispronunciation" }),
        row({ source: "shadow", error_kind: "omission", target_text: "the" }),
        row({ source: "sentence_coach", error_kind: "mispronunciation", target_text: "ship" }),
      ]),
    ).toEqual([]);
  });

  it("does not offer a version that marks as right as the wrong one", () => {
    expect(groupDrillErrors([row({ produced_text: "i went to the market." })])[0].said).toBeNull();
  });
});

describe("gapFor", () => {
  it("blanks exactly what the learner got wrong", () => {
    expect(gapFor("I went to the market", "I went to market")).toEqual({ before: "I went to", answer: "the", after: "market" });
    expect(gapFor("She has lived here", "She have lived here")).toEqual({ before: "She", answer: "has", after: "lived here" });
    expect(gapFor("I depend on you", "I depend from you")?.answer).toBe("on");
  });

  it("is no exercise when a word was added, most of it changed, or nothing is on record", () => {
    expect(gapFor("I like tea", "I like the tea")).toBeNull();
    expect(gapFor("Where are you going", "You go where now")).toBeNull();
    expect(gapFor("an apple", "a apple")).toBeNull();
    expect(gapFor("I like tea", null)).toBeNull();
  });
});

describe("buildDrillCard", () => {
  it("sets the learner's version beside the right one, once each", () => {
    const { choices } = buildDrillCard(error(), extras, 0);
    expect(choices.filter((c) => c.correct).map((c) => c.text)).toEqual(["I went to the market"]);
    expect(choices.filter((c) => c.yours).map((c) => c.text)).toEqual(["I went to market"]);
    expect(choices).toHaveLength(3);
  });

  it("drops an invented wrong option that is in fact right", () => {
    const { choices } = buildDrillCard(error({ said: null }), { ...extras, distractor: "i went to the market!" }, 0);
    expect(choices).toEqual([]);
  });

  it("varies the writing exercise and never hands over the answer in order", () => {
    expect(buildDrillCard(error(), extras, 0)).toMatchObject({ produce: "gap", gap: { answer: "the" } });
    const built = buildDrillCard(error(), extras, 1, () => 0.999);
    expect(built.produce).toBe("build");
    expect(built.tiles).not.toEqual(["I", "went", "to", "the", "market"]);
    expect([...built.tiles!].sort()).toEqual(["I", "market", "the", "to", "went"]);
    expect(buildDrillCard(error({ target: "bakery", said: "bakry", kind: "spelling" }), extras, 1).produce).toBe("type");
    expect(buildDrillCard(error({ kind: "word_order", said: "went I to the market" }), extras, 0).produce).toBe("build");
  });

  it("prefers the reason the first correction gave", () => {
    expect(buildDrillCard(error({ why: "السبب الأول" }), extras, 0).why).toBe("السبب الأول");
    expect(buildDrillCard(error(), extras, 0).why).toBe(extras.why);
  });
});

describe("parseDrillExtras", () => {
  it("keeps what is usable and drops the rest", () => {
    const parsed = parseDrillExtras({
      cards: [
        { n: 1, meaning_ar: "رحت السوق", situation_ar: "English only", why_ar: "لأن", distractor_en: "كلام" },
        { n: 2, meaning_ar: "I went", situation_ar: "", why_ar: "", distractor_en: "" },
        { n: 1, meaning_ar: "مكرر", situation_ar: "", why_ar: "", distractor_en: "" },
        "nonsense",
      ],
    });
    expect([...parsed]).toEqual([[1, { meaning: "رحت السوق", situation: "", why: "لأن", distractor: null }]]);
    expect(parseDrillExtras("text").size).toBe(0);
  });
});

describe("parseDrillResults", () => {
  it("bounds the list and takes the first answer for each target", () => {
    expect(parseDrillResults([{ target: " a b ", answer: " a  b " }, { target: "a b", answer: "x" }, null, { answer: "y" }])).toEqual([
      { target: "a b", answer: "a b" },
    ]);
    expect(parseDrillResults(Array.from({ length: 50 }, (_, i) => ({ target: `t${i}`, answer: "" })))).toHaveLength(5);
    expect(parseDrillResults("no")).toEqual([]);
  });
});
