import type { Dialect } from "@/config";

/**
 * The three lines a visitor can try on the landing page before signing up.
 *
 * Chosen because school English teaches none of them and because the three
 * dialects say each one differently, which is the thing this app does that a
 * general English app does not. Written by hand, so the glosses are samples of
 * dialect and not interface text: they are never translated.
 */
export interface DemoLine {
  /** The line, split so the phrase to stop on stands alone. */
  before: string;
  phrase: string;
  after: string;
  /** What the phrase means, and the whole line, as each dialect says it. */
  meaning: Record<Dialect, { phrase: string; line: string }>;
}

export const DEMO_LINES: readonly DemoLine[] = [
  {
    before: "",
    phrase: "Wanna",
    after: " grab a coffee?",
    meaning: {
      Gulf: { phrase: "تبي", line: "تبي نشرب قهوة؟" },
      Egyptian: { phrase: "عايز", line: "عايز نشرب قهوة؟" },
      Yemeni: { phrase: "تشتي", line: "تشتي نشرب قهوة؟" },
    },
  },
  {
    before: "I'm not gonna lie, that was ",
    phrase: "rough",
    after: ".",
    meaning: {
      Gulf: { phrase: "صعبة", line: "ما راح أكذب عليك، كانت صعبة." },
      Egyptian: { phrase: "صعبة", line: "مش هكدب عليك، كانت صعبة." },
      Yemeni: { phrase: "صعبة", line: "ما شاكذبش عليك، كانت صعبة." },
    },
  },
  {
    before: "I'm running late, ",
    phrase: "my bad",
    after: ".",
    meaning: {
      Gulf: { phrase: "السموحة", line: "بتأخر عليك، السموحة." },
      Egyptian: { phrase: "حقك عليا", line: "هتأخر عليك، حقك عليا." },
      Yemeni: { phrase: "سامحني", line: "شتأخر عليك، سامحني." },
    },
  },
];
