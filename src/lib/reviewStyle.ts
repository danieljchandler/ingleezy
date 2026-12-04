/**
 * How a learner wants to be reviewed: flip cards they grade themselves, or
 * questions the app grades.
 */
export type ReviewStyle = "flashcards" | "quiz";

export const REVIEW_STYLES: readonly ReviewStyle[] = ["flashcards", "quiz"];

export const DEFAULT_REVIEW_STYLE: ReviewStyle = "flashcards";

export function isReviewStyle(value: unknown): value is ReviewStyle {
  return typeof value === "string" && (REVIEW_STYLES as readonly string[]).includes(value);
}

const KEY = "ingleezy:review-style";
const EVENT = "ingleezy:review-style-changed";

export function loadReviewStyle(): ReviewStyle {
  try {
    const raw = localStorage.getItem(KEY);
    return isReviewStyle(raw) ? raw : DEFAULT_REVIEW_STYLE;
  } catch {
    return DEFAULT_REVIEW_STYLE;
  }
}

export function saveReviewStyle(style: ReviewStyle) {
  try {
    localStorage.setItem(KEY, style);
    window.dispatchEvent(new CustomEvent(EVENT));
  } catch {
    /* no-op */
  }
}

export function subscribeReviewStyle(cb: () => void) {
  const handler = () => cb();
  window.addEventListener(EVENT, handler as EventListener);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler as EventListener);
    window.removeEventListener("storage", handler);
  };
}
