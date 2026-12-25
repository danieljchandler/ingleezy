/**
 * The first lesson of each level.
 *
 * Written out because the landing page links to one before any lesson has been
 * fetched. They come from the lessons' permanent keys, so they never change;
 * firstLesson.test.ts checks them against `idFor`.
 */
export const FIRST_LESSONS = {
  A1: "768e6cc1-6c85-56b7-8eb7-8c891cb39e8d",
  A2: "577ab927-bffa-51b0-8c92-1d3471e71e04",
  B1: "d642455a-fb1c-5fbb-8975-e2c4716bfee3",
} as const;

/** Where a learner starts, from the level they gave themselves in onboarding. */
export function firstLessonFor(level: string): string {
  if (level === "elementary") return FIRST_LESSONS.A2;
  if (level === "intermediate" || level === "advanced") return FIRST_LESSONS.B1;
  return FIRST_LESSONS.A1;
}
