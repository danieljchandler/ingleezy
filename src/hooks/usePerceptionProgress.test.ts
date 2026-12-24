import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { usePerceptionProgress } from "./usePerceptionProgress";

const round = { contrastId: "p-b", attempts: 10, correct: 8, seconds: 40 };

beforeEach(() => localStorage.clear());

describe("usePerceptionProgress", () => {
  it("adds a signed-in learner's round to their row", async () => {
    const { result, backend: { db } } = renderHookWithProviders(() => usePerceptionProgress(), {
      persona: "free",
      seed: (store) => store.db.seed("user_perception_progress", []),
    });
    await waitFor(() => expect(result.current).toMatchObject({ signedIn: true, isLoading: false }));
    await act(() => result.current.recordRound(round));
    await act(() => result.current.recordRound(round));
    expect(db.rows("user_perception_progress")).toHaveLength(1);
    expect(db.rows("user_perception_progress")[0]).toMatchObject({ contrast_id: "p-b", attempts: 20, correct: 16, seconds: 80 });
    await waitFor(() => expect(result.current.rows?.["p-b"].attempts).toBe(20));
  });

  it("keeps a visitor's progress on the device", async () => {
    const first = renderHookWithProviders(() => usePerceptionProgress(), { persona: "anonymous" });
    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    await act(() => first.result.current.recordRound(round));
    expect(first.result.current.rows?.["p-b"].correct).toBe(8);
    first.unmount();
    const again = renderHookWithProviders(() => usePerceptionProgress(), { persona: "anonymous" });
    expect(again.result.current.rows?.["p-b"].correct).toBe(8);
  });

  it("tells a failed read from no progress, and a failed save from a saved one", async () => {
    const { result, backend: { db } } = renderHookWithProviders(() => usePerceptionProgress(), {
      persona: "free",
      seed: (store) => store.db.seed("user_perception_progress", []),
    });
    await waitFor(() => expect(result.current).toMatchObject({ signedIn: true, isLoading: false }));
    db.failAlways("user_perception_progress");
    await expect(result.current.recordRound(round)).rejects.toBeTruthy();
    await act(async () => void (await result.current.refetch()));
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
