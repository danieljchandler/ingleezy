import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { useFsrsCalibration } from "./useFsrsCalibration";
import { MIN_REVIEWS_TO_CALIBRATE } from "@/lib/spacedRepetition";

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  stats: undefined as
    | { recentRetentionRate?: number; recentReviewedCount?: number }
    | undefined,
  retention: 0.9,
  weights: null as readonly number[] | null,
  headCalls: [] as Array<{ opts: unknown }>,
  totalCount: 0,
  againCount: 0,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: (_cols: string, opts?: unknown) => {
        state.headCalls.push({ opts });
        let isAgainQuery = false;
        const builder = {
          eq: (col: string, val: unknown) => {
            if (col === "rating" && val === "again") isAgainQuery = true;
            return builder;
          },
          gte: () => builder,
          not: () => builder,
          then: (
            onFulfilled?: ((v: { count: number; error: null }) => unknown) | null,
          ) =>
            Promise.resolve({
              count: isAgainQuery ? state.againCount : state.totalCount,
              error: null,
            }).then(onFulfilled),
        };
        return builder;
      },
    }),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: state.user }),
}));
vi.mock("@/hooks/useSRSStats", () => ({
  useSRSStats: () => ({ data: state.stats }),
}));
vi.mock("@/hooks/useDesiredRetention", () => ({
  useDesiredRetention: () => state.retention,
}));
vi.mock("@/hooks/useFsrsWeights", () => ({
  useFsrsWeights: () => ({ weights: state.weights, fittedAt: null, reviews: null, isLoading: false }),
}));

function calibration() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  return renderHook(() => useFsrsCalibration(), { wrapper }).result.current;
}

describe("useFsrsCalibration", () => {
  it("steps aside entirely once the learner has fitted weights", () => {
    state.stats = { recentRetentionRate: 96, recentReviewedCount: 2000 };
    state.retention = 0.9;
    state.weights = new Array(21).fill(0.5);
    expect(calibration()).toBe(1);
    state.weights = null;
  });

  it("leaves the schedule alone before the stats have loaded", () => {
    state.stats = undefined;
    expect(calibration()).toBe(1);
  });

  it("leaves the schedule alone on a thin review history", () => {
    state.stats = { recentRetentionRate: 97, recentReviewedCount: MIN_REVIEWS_TO_CALIBRATE - 1 };
    expect(calibration()).toBe(1);
  });

  it("stretches intervals for a learner recalling above their target", () => {
    state.stats = { recentRetentionRate: 96, recentReviewedCount: 2000 };
    state.retention = 0.9;
    expect(calibration()).toBeGreaterThan(1);
  });

  it("shortens intervals for a learner recalling below their target", () => {
    state.stats = { recentRetentionRate: 80, recentReviewedCount: 2000 };
    state.retention = 0.9;
    expect(calibration()).toBeLessThan(1);
  });

  it("compares against the learner's own target, not a fixed 90%", () => {
    state.stats = { recentRetentionRate: 85, recentReviewedCount: 2000 };
    state.retention = 0.85;
    expect(calibration()).toBeCloseTo(1, 6);
  });

  it("queries review_log with count=exact head=true when stats omit recent window counts", async () => {
    state.user = { id: "u-cal" };
    state.stats = {};
    state.retention = 0.9;
    state.totalCount = 2000;
    state.againCount = 80;
    state.headCalls = [];

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => useFsrsCalibration(), { wrapper });

    await waitFor(() => expect(result.current).toBeGreaterThan(1));
    expect(state.headCalls).toEqual([
      { opts: { count: "exact", head: true } },
      { opts: { count: "exact", head: true } },
    ]);
    state.user = null;
  });
});
