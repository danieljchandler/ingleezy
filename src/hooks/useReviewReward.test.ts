import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

const mutateXp = vi.fn();
const mutateReviews = vi.fn();

vi.mock("@/hooks/useGamification", () => ({
  useAddXP: () => ({ mutate: mutateXp }),
  useIncrementReviews: () => ({ mutate: mutateReviews }),
}));

import { REVIEW_XP, useReviewReward } from "@/hooks/useReviewReward";

describe("useReviewReward", () => {
  beforeEach(() => {
    mutateXp.mockReset();
    mutateReviews.mockReset();
  });

  it("pays review XP and increments review count on the first rating", () => {
    const { result } = renderHook(() => useReviewReward());
    let paid = false;
    act(() => {
      paid = result.current.rewardRating("word-1:recognition");
    });
    expect(paid).toBe(true);
    expect(mutateXp).toHaveBeenCalledWith({ amount: REVIEW_XP, reason: "review" });
    expect(mutateReviews).toHaveBeenCalledTimes(1);
  });

  it("skips reward once after ratingUndone for that card, then pays normally afterwards", () => {
    const { result } = renderHook(() => useReviewReward());
    act(() => {
      result.current.ratingUndone("word-1:recognition");
    });
    let paid = true;
    act(() => {
      paid = result.current.rewardRating("word-1:recognition");
    });
    expect(paid).toBe(false);
    expect(mutateXp).not.toHaveBeenCalled();

    act(() => {
      paid = result.current.rewardRating("word-1:recognition");
    });
    expect(paid).toBe(true);
    expect(mutateXp).toHaveBeenCalledTimes(1);
  });
});
