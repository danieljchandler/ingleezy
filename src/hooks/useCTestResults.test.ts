import { act, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { resultLevel, useCTestResults } from "./useCTestResults";

const scores = [{ level: "A1" as const, correct: 9, total: 12, percent: 75, results: [] }];

describe("useCTestResults", () => {
  it("saves the score with its passages, then lists it, and leaves the profile alone", async () => {
    const { result, backend } = renderHookWithProviders(() => useCTestResults(), {
      persona: "free",
      seed: (b) => b.db.seed("c_test_results", []),
    });
    await waitFor(() => expect(result.current.past.data).toEqual([]));
    const profile = structuredClone(backend.db.rows("profiles"));
    await act(() => result.current.save.mutateAsync({ outcome: { score: 15, level: "A1" }, scores }));
    expect(backend.db.rows("c_test_results")[0]).toMatchObject({
      score: 15,
      detail: { level: "A1", passages: [{ level: "A1", correct: 9, total: 12 }] },
    });
    await waitFor(() => expect(result.current.past.data).toHaveLength(1));
    expect(backend.db.rows("profiles")).toEqual(profile);
  });

  it("reads a stored level only when there is one", () => {
    expect(resultLevel({ level: "B1" })).toBe("B1");
    expect(resultLevel({ level: null })).toBeNull();
    expect(resultLevel(null)).toBeNull();
  });
});
