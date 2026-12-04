/**
 * The daily recap, client side: what the strip on screen decides, and the
 * session page's half of the conversation.
 *
 * The recap is the debrief's next-morning counterpart: a guided chat with the
 * tutor over what the learner did yesterday (or, when yesterday was empty,
 * over the last week). The server builds the plan from what the app recorded
 * (`_shared/recapCore.ts`, `_shared/recapWindow.ts`). The thread, its wire
 * form and which card follows which step are the debrief's own
 * (`videoDebrief.ts`); this file adds what is the recap's alone: the
 * learner's clock, the outcome sent when a session ends, and when the strip
 * has earned its place on screen.
 */
import type {
  RecapPlan as ServerRecapPlan,
  RecapOutcome,
  RecapStep,
} from "../../supabase/functions/_shared/recapCore";
import { localDateKey } from "./localDate";
import type { SessionItem } from "./videoDebrief";

export {
  RECAP_STEPS,
  RECAP_STEP_LABELS,
  isRecapStep,
  windowLabel,
  windowTitle,
  type RecapCounts,
  type RecapOutcome,
  type RecapQuizItem,
  type RecapShadowLine,
  type RecapSlip,
  type RecapStep,
} from "../../supabase/functions/_shared/recapCore";

/** Where the recap lives. */
export const RECAP_PATH = "/recap";

/** The Today-queue task id, and so the key completion is stored under. */
export const RECAP_TASK_ID = "recap";

/** XP for a finished session: between the daily story and the challenge. */
export const RECAP_XP = 25;

/** What `daily-recap`'s summary action answers. */
export interface RecapSummary {
  /** The learner's local date the summary is for (their "today"). */
  date: string;
  /** 1 when yesterday had something in it; 7 when the week stood in for it. */
  windowDays: number;
  hasContent: boolean;
  counts: ServerRecapPlan["counts"];
  /** One line saying what there is to go over. */
  headline: string;
  firstVideo: string | null;
  status: "none" | "ready" | "completed";
}

/** What `daily-recap`'s plan action answers. */
export interface RecapPlan extends ServerRecapPlan {
  status: "ready" | "completed";
  /** False when the plan could not be kept (the migration is not applied); the same plan is rebuilt per request. */
  stored: boolean;
}

export type RecapItem = SessionItem<RecapStep>;

/**
 * What the client tells the server about its clock.
 *
 * Profiles store no timezone, and "yesterday" computed in UTC is the wrong
 * day for a learner far from it, so each request carries the learner's local
 * date and offset. The offset is east-positive (the opposite sign to
 * `getTimezoneOffset`), matching what the server parses.
 */
export function recapClock(now: Date = new Date()): { localDate: string; tzOffsetMinutes: number } {
  // `-0` for a learner on UTC would round-trip as 0 but fail a strict equality.
  return { localDate: localDateKey(now), tzOffsetMinutes: 0 - now.getTimezoneOffset() || 0 };
}

/** What a finished session reports back: the card results and the steps it got through. */
export function recapOutcome(items: RecapItem[], doneSteps: Iterable<RecapStep>): RecapOutcome {
  const quiz = items.find((item): item is Extract<RecapItem, { kind: "quiz" }> => item.kind === "quiz");
  return {
    quiz: quiz?.outcomes ?? [],
    shadow: items.flatMap((item) => (item.kind === "shadow" && item.outcome ? [item.outcome] : [])),
    stepsDone: [...doneSteps],
  };
}

// ── The strip ──────────────────────────────────────────────────────────────

const NUDGE_KEY = "ingleezy:recap-nudge:v1";

/** Whether the learner waved today's strip away on this device. */
export function isRecapNudgeDismissed(date: string): boolean {
  try {
    return window.localStorage.getItem(NUDGE_KEY) === date;
  } catch {
    return false;
  }
}

/** Wave today's strip away. It comes back tomorrow, when there is a new day to go over. */
export function dismissRecapNudge(date: string): void {
  try {
    window.localStorage.setItem(NUDGE_KEY, date);
  } catch {
    // Private mode or a full quota: the strip will simply return on reload.
  }
}

export interface NudgeDecision {
  /** A route where chrome belongs, and not a tutor session itself. */
  routeAllowed: boolean;
  isAuthenticated: boolean;
  summary: RecapSummary | null | undefined;
  /** Waved away today on this device. */
  dismissed: boolean;
  /** Done today, by this device's Today queue or by the server's record. */
  completedToday: boolean;
}

/**
 * Whether the strip has earned its place on this screen.
 *
 * It shows for a signed-in learner, on a route where chrome belongs, when
 * there is something to go over, and until the learner either does it or
 * waves it away for the day. Never while the summary is still loading: a
 * strip that appears a second after the page did is a strip the thumb was
 * about to land next to.
 */
export function shouldShowRecapNudge(decision: NudgeDecision): boolean {
  if (!decision.routeAllowed || !decision.isAuthenticated) return false;
  const { summary } = decision;
  if (!summary || !summary.hasContent) return false;
  if (summary.status === "completed" || decision.completedToday || decision.dismissed) return false;
  return true;
}

/**
 * Routes the strip stays off: the two tutor sessions (a second tutor over a
 * tutor is two voices talking past each other) and the video page, where it
 * would sit over the player.
 */
export function isRecapNudgeRoute(pathname: string): boolean {
  return !(
    pathname.startsWith(RECAP_PATH) ||
    pathname.startsWith("/debrief/") ||
    pathname.startsWith("/discover/")
  );
}

/** «مراجعة أمس» or «مراجعة الأسبوع»: chrome, so simple MSA. */
export function recapTitle(windowDays: number): string {
  return windowDays <= 1 ? "مراجعة أمس" : "مراجعة الأسبوع";
}
