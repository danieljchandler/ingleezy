import type { Dialect } from "@/config";

/**
 * What a new learner has answered so far, kept for the visit.
 *
 * The level step links to the placement test, which is another page: without
 * this, taking the test meant starting the questions again. Session storage,
 * because half an answer should not outlive the visit.
 */
const KEY = "ingleezy_onboarding_draft";

export interface OnboardingDraft {
  step: string;
  dialect: Dialect;
  /** Set when theirs is none of the three: see otherDialects.ts. */
  otherDialect: string | null;
  level: string;
  goal: string;
  reason: string | null;
  interests: string[];
  name: string;
}

export function readOnboardingDraft(): Partial<OnboardingDraft> | null {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return parsed && typeof parsed === "object" ? (parsed as Partial<OnboardingDraft>) : null;
  } catch {
    return null;
  }
}

/** Adds to what is there. A draft that cannot be kept costs a retype, never the page. */
export function saveOnboardingDraft(changes: Partial<OnboardingDraft>): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...readOnboardingDraft(), ...changes }));
  } catch {
    /* private mode, or full */
  }
}

export function clearOnboardingDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/** The self-described level a placement result stands for. */
export const levelFromCefr = (cefr: string): string =>
  cefr === "A1" ? "beginner" : cefr === "A2" ? "elementary" : cefr === "B1" ? "intermediate" : "advanced";
