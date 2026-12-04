import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useReviewScheduleOptions } from "./useReviewScheduleOptions";

vi.mock("@/hooks/useDesiredRetention", () => ({ useDesiredRetention: () => 0.85 }));
vi.mock("@/hooks/useFsrsCalibration", () => ({ useFsrsCalibration: () => 1.15 }));
vi.mock("@/hooks/useFsrsWeights", () => ({ useFsrsWeights: () => ({ weights: [0.2] }) }));

describe("useReviewScheduleOptions", () => {
  it("composes desiredRetention, stabilityMultiplier, weights, and fuzzSeed", () => {
    const { result } = renderHook(() => useReviewScheduleOptions());
    expect(result.current("card-42")).toEqual({
      desiredRetention: 0.85,
      stabilityMultiplier: 1.15,
      weights: [0.2],
      fuzzSeed: "card-42",
    });
  });
});
