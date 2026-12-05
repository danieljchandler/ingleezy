import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dismissRecapNudge,
  isRecapNudgeDismissed,
  isRecapNudgeRoute,
  recapClock,
  recapOutcome,
  recapTitle,
  shouldShowRecapNudge,
  type NudgeDecision,
  type RecapItem,
  type RecapSummary,
} from "./recap";

/**
 * The recap's client logic: the clock each request carries, the outcome a
 * finished session sends, and when the strip offering the recap is shown.
 */

const SUMMARY: RecapSummary = {
  date: "2026-12-04",
  windowDays: 1,
  hasContent: true,
  counts: { videos: 1, words: 3, lookups: 2, slips: 1, lessons: 0, stories: 0, chats: 0 },
  headline: "أمس: مقطع واحد و3 كلمات",
  firstVideo: "At the café",
  status: "ready",
};

const decision = (over: Partial<NudgeDecision> = {}): NudgeDecision => ({
  routeAllowed: true,
  isAuthenticated: true,
  summary: SUMMARY,
  dismissed: false,
  completedToday: false,
  ...over,
});

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("recapClock", () => {
  it("sends the local date and an east-positive offset", () => {
    const now = new Date(2026, 11, 4, 9, 30);
    const clock = recapClock(now);
    expect(clock.localDate).toBe("2026-12-04");
    expect(clock.tzOffsetMinutes).toBe(-now.getTimezoneOffset() || 0);
  });

  it("never sends -0 for a learner on UTC", () => {
    const now = new Date(2026, 11, 4);
    vi.spyOn(now, "getTimezoneOffset").mockReturnValue(0);
    expect(Object.is(recapClock(now).tzOffsetMinutes, 0)).toBe(true);
  });

  it("defaults to now", () => {
    expect(recapClock().localDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("recapOutcome", () => {
  it("collects the quiz, every finished shadowing line and the steps done", () => {
    const items: RecapItem[] = [
      { kind: "tutor", id: "1", step: "yesterday", text: "Hi", streaming: false },
      { kind: "quiz", id: "2", step: "words", outcomes: [{ english: "busy", arabic: "مشغول", correct: true }] },
      { kind: "shadow", id: "3", step: "shadow", lineIndex: 0, outcome: { lineNumber: 2, english: "Hello", score: 70 } },
      { kind: "shadow", id: "4", step: "shadow", lineIndex: 1 },
    ];
    expect(recapOutcome(items, new Set(["yesterday", "words"] as const))).toEqual({
      quiz: [{ english: "busy", arabic: "مشغول", correct: true }],
      shadow: [{ lineNumber: 2, english: "Hello", score: 70 }],
      stepsDone: ["yesterday", "words"],
    });
  });

  it("is empty for a session that skipped its cards", () => {
    expect(recapOutcome([], [])).toEqual({ quiz: [], shadow: [], stepsDone: [] });
  });
});

describe("the strip's per-day dismissal", () => {
  it("is remembered for the day it was dismissed and no other", () => {
    expect(isRecapNudgeDismissed("2026-12-04")).toBe(false);
    dismissRecapNudge("2026-12-04");
    expect(isRecapNudgeDismissed("2026-12-04")).toBe(true);
    expect(isRecapNudgeDismissed("2026-12-05")).toBe(false);
  });

  it("survives storage that refuses to work", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => dismissRecapNudge("2026-12-04")).not.toThrow();
    expect(isRecapNudgeDismissed("2026-12-04")).toBe(false);
  });
});

describe("shouldShowRecapNudge", () => {
  it("shows for a signed-in learner with something to go over", () => {
    expect(shouldShowRecapNudge(decision())).toBe(true);
  });

  it.each([
    ["on a route it does not belong on", { routeAllowed: false }],
    ["to a visitor", { isAuthenticated: false }],
    ["while the summary is loading", { summary: undefined }],
    ["when there is nothing to go over", { summary: { ...SUMMARY, hasContent: false } }],
    ["once the server has it done", { summary: { ...SUMMARY, status: "completed" as const } }],
    ["once this device has it done", { completedToday: true }],
    ["once waved away today", { dismissed: true }],
  ])("stays hidden %s", (_why, over) => {
    expect(shouldShowRecapNudge(decision(over))).toBe(false);
  });
});

describe("isRecapNudgeRoute", () => {
  it("keeps off the tutor sessions and the video page", () => {
    expect(isRecapNudgeRoute("/recap")).toBe(false);
    expect(isRecapNudgeRoute("/debrief/v1")).toBe(false);
    expect(isRecapNudgeRoute("/discover/v1")).toBe(false);
  });

  it("shows on the rest", () => {
    expect(isRecapNudgeRoute("/today")).toBe(true);
    expect(isRecapNudgeRoute("/discover")).toBe(true);
  });
});

describe("recapTitle", () => {
  it("names yesterday or the week", () => {
    expect(recapTitle(1)).toBe("مراجعة أمس");
    expect(recapTitle(7)).toBe("مراجعة الأسبوع");
  });
});
