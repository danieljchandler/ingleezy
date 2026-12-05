/**
 * The Ask page's modes, and how a question picks one.
 *
 * One page hosts four bodies that used to be four pages. Each keeps its old
 * address (`to`), which is what makes a tab a real link: a bookmark, a push
 * notification or a spec that navigates by URL lands on the Ask page with that
 * mode open, and the route's own sign-in gate still applies.
 *
 * Ingleezy's learner speaks Arabic and is learning English, so the direction
 * is the reverse of the app this was ported from: Arabic in asks how to say it
 * in English; English in asks what it means.
 */

export type AskMode = "translate" | "say" | "culture" | "saved";

export interface AskModeSpec {
  mode: AskMode;
  /** The tab's label: chrome, so simple MSA. */
  label: string;
  /** The address that renders the Ask page with this mode preset. */
  to: string;
}

export const ASK_MODES: readonly AskModeSpec[] = [
  { mode: "say", label: "كيف أقول؟", to: "/how-do-i-say" },
  { mode: "translate", label: "ترجمة", to: "/translate" },
  { mode: "culture", label: "آداب وثقافة", to: "/culture-guide" },
  { mode: "saved", label: "المحفوظة", to: "/translate/saved" },
];

/** The chip under an answer: the one lens on what was just asked that
 *  Ingleezy has. (The dialect-comparison and Fusha lenses are Arabic-only.) */
export const LENS_CHIPS: readonly { mode: AskMode; label: string }[] = [
  { mode: "culture", label: "هل هذا مناسب هناك؟" },
];

// The Arabic block and its supplements and presentation forms: any one of
// these is enough, so "hello مرحبا" counts as Arabic in.
const ARABIC_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

/** True when the text holds any Arabic-script character. */
export function hasArabicScript(text: string): boolean {
  return ARABIC_SCRIPT.test(text);
}

/** Arabic in asks for the natural way to say it in English; English in asks
 *  for a sentence-by-sentence breakdown in the learner's dialect. */
export function modeForQuery(text: string): "translate" | "say" {
  return hasArabicScript(text) ? "say" : "translate";
}

/** The mode an address presets, or null for `/ask` and anything unknown. */
export function modeForPath(pathname: string): AskMode | null {
  return ASK_MODES.find((spec) => spec.to === pathname)?.mode ?? null;
}

/** Culture Guide caps a message at 2000 characters. */
const CULTURE_MAX = 2000;

/** What a lens is asked, given the question that was just answered. Culture
 *  is a conversation, so it gets a sentence around the query. */
export function lensQuery(mode: AskMode, query: string): string {
  if (mode === "culture") return `هل يناسب أن أقول هذا هناك؟ ${query}`.slice(0, CULTURE_MAX);
  return query;
}
