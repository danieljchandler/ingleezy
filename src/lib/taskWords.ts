import type { TodayTaskId } from "@/hooks/useTodayQueue";

/** Each daily task's name in English, drawn beside its Arabic title. */
export const TASK_WORD: Record<TodayTaskId, string> = {
  flashcards: "Review",
  "daily-challenge": "Challenge",
  "daily-story": "Story",
  reading: "Read",
  listening: "Watch",
  souq: "News",
  "set-phrases": "Phrases",
  recap: "Recap",
};
