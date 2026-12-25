/**
 * Where the Ask AI assistant is switched off, and where only its floating
 * button steps aside. Both lists carry their reason, because the default is on.
 */
export const ASSISTANT_OFF_ROUTES: ReadonlyArray<readonly [prefix: string, reason: string]> = [
  ["/auth", "the sign-in form: there is no learner yet, and nothing on the page to ask about"],
  ["/reset-password", "arrived at from an email link; a password form is not a lesson"],
  ["/onboarding", "a guided first run that asks its own questions"],
  ["/admin", "the staff console; the tutor has no context for it"],
  ["/print", "print layouts: whatever is on the page ends up on the paper"],
  ["/debrief", "itself a tutor chat about the video; two tutors would talk past each other"],
  ["/recap", "itself a tutor chat about the learner's day"],
];

/** True when the assistant (button, shortcut and panel) is switched off here. */
export function isAssistantOffRoute(pathname: string): boolean {
  return ASSISTANT_OFF_ROUTES.some(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Where the floating button is hidden while the assistant stays on (panel and
 * Cmd/Ctrl+K). On these screens it sat on something the learner has to tap,
 * and each has its own Ask AI chip or is itself a composer.
 */
export const ASK_AI_FAB_HIDDEN_ROUTES: ReadonlyArray<readonly [pattern: RegExp, reason: string]> = [
  [/^\/review(\/|$)/, "review decks: every card has its own Ask AI chip, and the button covered a rating"],
  [/^\/quiz\/[^/]+/, "lesson quiz: each question has its own Ask AI chip"],
  [/^\/learn\/[^/]+/, "lesson runner: the cards carry their own Ask AI chips"],
  [/^\/set-phrases\/(practice|review)(\/|$)/, "the scenario and the phrase each have an Ask AI chip"],
  [/^\/discover\/[^/]+/, "the video player: every transcript line has an Ask AI chip"],
  [/^\/(ask|translate|how-do-i-say|culture-guide|conversation)$/, "the page is itself a composer"],
  [/^\/battles\/[^/]+/, "a timed quiz, where a tutor one tap away is the answer key"],
  [/^\/daily-challenge$/, "a short scored test; its feedback carries its own chip"],
  [/^\/placement(\/|$)/, "a test"],
];

/** True when the floating Ask AI button should not be drawn on this route. */
export function isAskAiFabHiddenRoute(pathname: string): boolean {
  return isAssistantOffRoute(pathname) || ASK_AI_FAB_HIDDEN_ROUTES.some(([re]) => re.test(pathname));
}
