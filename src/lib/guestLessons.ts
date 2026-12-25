/**
 * Lessons a visitor finished before having an account, kept on this device
 * until they make one (GuestLessonClaim.tsx).
 *
 * The end of a visitor's lesson promises that signing up keeps it. This is
 * what makes that true.
 */
const KEY = "ingleezy:guestLessons";
/** Joining can mean waiting for an invite, so a month, and no longer: phones get shared. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface GuestLesson {
  lessonId: string;
  /** Percentage, as the summary showed it. */
  score: number;
  /** Screens in the lesson. */
  total: number;
  words: { id: string; correct: boolean }[];
  finishedAt: number;
}

export function readGuestLessons(now = Date.now()): GuestLesson[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return (parsed as Partial<GuestLesson>[]).filter(
      (l): l is GuestLesson =>
        typeof l?.lessonId === "string" && typeof l.score === "number" && typeof l.total === "number" &&
        Array.isArray(l.words) && typeof l.finishedAt === "number" && now - l.finishedAt < KEEP_MS,
    );
  } catch {
    return [];
  }
}

function write(lessons: GuestLesson[]): void {
  try {
    if (lessons.length) localStorage.setItem(KEY, JSON.stringify(lessons));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode, or full: the lesson was still done */
  }
}

/** Keeps one attempt per lesson: the latest. */
export function keepGuestLesson(lesson: GuestLesson): void {
  write([...readGuestLessons().filter((l) => l.lessonId !== lesson.lessonId), lesson]);
}

/** Hands the lessons over and forgets them, so two tabs cannot both save them. */
export function takeGuestLessons(): GuestLesson[] {
  const lessons = readGuestLessons();
  write([]);
  return lessons;
}
