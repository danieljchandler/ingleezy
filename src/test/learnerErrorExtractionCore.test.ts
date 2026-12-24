import { describe, expect, it } from "vitest";
import {
  learnerWordCount,
  normalizeConversationErrors,
  type ConversationTurn,
} from "../../supabase/functions/_shared/learnerErrorExtractionCore";

/** A model reads the conversation; these rules decide which of its findings become the learner's mistakes. */

const turns: ConversationTurn[] = [
  { role: "assistant", content: "What did you do yesterday? I goed home." },
  { role: "user", content: "Yesterday I go to beach with my friend, it was very beautifull." },
];
const found = (over: Record<string, unknown> = {}) => ({
  said: "I go to beach",
  correct: "I went to the beach",
  kind: "verb_tense",
  why_ar: "تتكلم عن أمس.",
  ...over,
});
const read = (errors: unknown[], source: "conversation" | "voice" = "conversation") =>
  normalizeConversationErrors({ errors }, turns, source);

describe("normalizeConversationErrors", () => {
  it("keeps a mistake the learner really made", () => {
    expect(read([found()])).toEqual([
      { said: "I go to beach", correct: "I went to the beach", kind: "verb_tense", why: "تتكلم عن أمس." },
    ]);
  });

  it("drops words the learner never said, the tutor's included", () => {
    expect(read([found({ said: "I goed home" }), found({ said: "He go to work" }), found({ said: "go to bea" })])).toEqual([]);
  });

  it("drops a fix that changes nothing but case and punctuation", () => {
    expect(read([found({ correct: "i go to beach!" })])).toEqual([]);
  });

  it("does not hold a call's transcript against anyone's spelling", () => {
    const spelling = found({ said: "very beautifull", correct: "very beautiful", kind: "spelling" });
    expect(read([spelling], "voice")).toEqual([]);
    expect(read([spelling])).toHaveLength(1);
  });

  it("files an unknown kind as other, drops an English reason, and lists each fix once", () => {
    expect(read([found({ kind: "vibes", why_ar: "past tense" }), found()])).toEqual([
      { said: "I go to beach", correct: "I went to the beach", kind: "other", why: "" },
    ]);
  });

  it("survives a malformed answer", () => {
    for (const output of [null, "x", { errors: "x" }, { errors: [null, 3, {}] }]) {
      expect(normalizeConversationErrors(output, turns, "voice")).toEqual([]);
    }
  });
});

it("counts only the learner's English words", () => {
  expect(learnerWordCount([...turns, { role: "user", content: "نعم, I'm fine 3" }])).toBe(14);
});
