import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";

const submitMock = vi.fn();

vi.mock("@/hooks/useReview", () => ({
  submitRatingToServer: (...args: unknown[]) => submitMock(...args),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/hooks/useReviewScheduleOptions", () => ({
  useReviewScheduleOptions: () => () => ({ desiredRetention: 0.88, stabilityMultiplier: 1.1, weights: null }),
}));

vi.mock("@/hooks/useGamification", () => ({
  useAddXP: () => ({ mutate: vi.fn() }),
  useIncrementReviews: () => ({ mutateAsync: vi.fn(async () => undefined) }),
  useCheckAchievements: () => ({ mutate: vi.fn() }),
}));

import { useReviewQueue } from "@/hooks/useReviewQueue";

function wrapper() {
  const qc = new QueryClient();
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe("useReviewQueue", () => {
  beforeEach(() => {
    localStorage.clear();
    submitMock.mockReset();
    submitMock.mockResolvedValue({ result: {}, rating: "good" });
  });

  it("forwards scheduleFor options and asked quiz metadata to submitRatingToServer", async () => {
    const { result } = renderHook(() => useReviewQueue(), { wrapper: wrapper() });

    act(() => {
      result.current.enqueue({
        wordId: "word-1",
        rating: "good",
        currentReview: null,
        direction: "recognition",
        asked: { format: "cloze", step: 2 },
      });
    });

    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
    expect(submitMock).toHaveBeenCalledWith(
      "user-1",
      "word-1",
      "good",
      null,
      "recognition",
      { desiredRetention: 0.88, stabilityMultiplier: 1.1, weights: null },
      { format: "cloze", step: 2 },
    );
  });
});
