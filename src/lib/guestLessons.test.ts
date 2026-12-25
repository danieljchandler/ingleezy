import { afterEach, describe, expect, it } from "vitest";
import { keepGuestLesson, readGuestLessons, takeGuestLessons, type GuestLesson } from "./guestLessons";

const lesson = (over: Partial<GuestLesson> = {}): GuestLesson => ({
  lessonId: "a", score: 80, total: 40, words: [{ id: "w", correct: true }], finishedAt: Date.now(), ...over,
});

afterEach(() => localStorage.clear());

describe("lessons finished without an account", () => {
  it("keeps the latest attempt at each lesson", () => {
    keepGuestLesson(lesson({ score: 50 }));
    keepGuestLesson(lesson({ lessonId: "b" }));
    keepGuestLesson(lesson({ score: 90 }));
    expect(readGuestLessons().map((l) => [l.lessonId, l.score])).toEqual([["b", 80], ["a", 90]]);
  });

  it("hands them over once", () => {
    keepGuestLesson(lesson());
    expect(takeGuestLessons()).toHaveLength(1);
    expect(takeGuestLessons()).toEqual([]);
  });

  it("lets them go after a month, and survives a store it did not write", () => {
    const later = 31 * 24 * 60 * 60 * 1000;
    keepGuestLesson(lesson());
    expect(readGuestLessons(Date.now() + later)).toEqual([]);
    for (const bad of ["{", "null", "[null, 3, {}]"]) {
      localStorage.setItem("ingleezy:guestLessons", bad);
      expect(readGuestLessons()).toEqual([]);
    }
  });
});
