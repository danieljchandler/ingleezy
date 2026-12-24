// Per-day task completion tracking via localStorage.
// Keyed by YYYY-MM-DD so it auto-resets at midnight (local time).

const KEY_PREFIX = "today.completed.";
const GOAL_KEY = "today.goal";
const DEFAULT_GOAL = 100;

const todayKey = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${KEY_PREFIX}${y}-${m}-${day}`;
};

const safeRead = (): Set<string> => {
  try {
    const raw = localStorage.getItem(todayKey());
    if (!raw) return new Set();
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
};

const safeWrite = (set: Set<string>) => {
  try {
    localStorage.setItem(todayKey(), JSON.stringify([...set]));
  } catch {
    // ignore (private mode, iframe, etc.)
  }
};

export const isTaskCompletedToday = (taskId: string): boolean => {
  return safeRead().has(taskId);
};

export const markTaskCompletedToday = (taskId: string) => {
  const set = safeRead();
  set.add(taskId);
  safeWrite(set);
  window.dispatchEvent(new CustomEvent("today:tasks-changed"));
};

export const getCompletedToday = (): string[] => [...safeRead()];

export const getDailyGoal = (): number => {
  try {
    const v = localStorage.getItem(GOAL_KEY);
    if (!v) return DEFAULT_GOAL;
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_GOAL;
  } catch {
    return DEFAULT_GOAL;
  }
};

export const setDailyGoal = (goal: number) => {
  try {
    localStorage.setItem(GOAL_KEY, String(goal));
    window.dispatchEvent(new CustomEvent("today:goal-changed"));
  } catch {
    // ignore
  }
};

/** The bounds the goal picker accepts: under 10 is one tap, over 1000 no day reaches. */
export const MIN_DAILY_GOAL = 10;
export const MAX_DAILY_GOAL = 1000;

/**
 * Today's XP. `award_xp` keeps `xp_today` per UTC day, so a row last written on
 * an earlier day is that day's figure and reads 0 now.
 */
export function xpEarnedToday(
  xp: { xp_today?: number | null; xp_today_date?: string | null } | null | undefined,
  now: Date = new Date(),
): number {
  if (!xp || xp.xp_today_date !== now.toISOString().slice(0, 10)) return 0;
  return xp.xp_today ?? 0;
}
