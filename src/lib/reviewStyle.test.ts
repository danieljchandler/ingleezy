import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_REVIEW_STYLE,
  isReviewStyle,
  loadReviewStyle,
  saveReviewStyle,
  subscribeReviewStyle,
} from "./reviewStyle";

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("reviewStyle", () => {
  it("defaults to flashcards", () => {
    expect(loadReviewStyle()).toBe(DEFAULT_REVIEW_STYLE);
    expect(loadReviewStyle()).toBe("flashcards");
  });

  it("ignores unknown stored values", () => {
    localStorage.setItem("ingleezy:review-style", "games");
    expect(loadReviewStyle()).toBe("flashcards");
    expect(isReviewStyle("quiz")).toBe(true);
    expect(isReviewStyle("flashcards")).toBe(true);
    expect(isReviewStyle("other")).toBe(false);
  });

  it("saves and notifies subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeReviewStyle(listener);

    saveReviewStyle("quiz");
    expect(loadReviewStyle()).toBe("quiz");
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    saveReviewStyle("flashcards");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(isReviewStyle(42)).toBe(false);

    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadReviewStyle()).toBe("flashcards");
    expect(() => saveReviewStyle("quiz")).not.toThrow();
    getSpy.mockRestore();
    setSpy.mockRestore();
  });
});
