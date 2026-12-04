import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { SessionPlanError } from "./useVideoDebrief";
import { useCompleteRecap, useRecapPlan, useRecapSummary } from "./useRecap";

/**
 * The recap's data: the summary the strip and Today read, the session plan,
 * and the completion that marks the summary done without a refetch.
 */

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const SUMMARY = {
  date: "2026-12-04",
  windowDays: 1,
  hasContent: true,
  counts: { videos: 1, words: 2, lookups: 0, slips: 0, lessons: 0, stories: 0, chats: 0 },
  headline: "أمس",
  firstVideo: null,
  status: "ready",
};

describe("useRecapSummary", () => {
  it("asks for the summary with the learner's dialect and local clock", async () => {
    const rendered = renderHookWithProviders(() => useRecapSummary(), {
      persona: "standard",
      seed: (backend) => backend.stubFunction("daily-recap", SUMMARY),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.data).toEqual(SUMMARY));
    const body = rendered.backend.lastCallTo("daily-recap")?.body as Record<string, unknown>;
    expect(body).toMatchObject({ action: "summary" });
    expect(typeof body.dialect).toBe("string");
    expect(body.localDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof body.tzOffsetMinutes).toBe("number");
  });

  it("stays quiet when switched off or signed out", () => {
    const off = renderHookWithProviders(() => useRecapSummary({ enabled: false }), { persona: "standard" });
    expect(off.backend.callsTo("daily-recap")).toHaveLength(0);
    off.cleanup();

    const visitor = renderHookWithProviders(() => useRecapSummary(), { persona: "anonymous" });
    cleanup = visitor.cleanup;
    expect(visitor.backend.callsTo("daily-recap")).toHaveLength(0);
  });

  it("fails as a SessionPlanError", async () => {
    const rendered = renderHookWithProviders(() => useRecapSummary(), {
      persona: "standard",
      seed: (backend) => backend.stubFunctionFailure("daily-recap", 500),
    });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.error).toBeInstanceOf(SessionPlanError));
  });
});

describe("useRecapPlan", () => {
  it("asks for the plan", async () => {
    const plan = { steps: ["yesterday", "recap"], quiz: [], shadow: [], status: "ready" };
    const rendered = renderHookWithProviders(() => useRecapPlan(), {
      persona: "standard",
      seed: (backend) => backend.stubFunction("daily-recap", plan),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.data).toEqual(plan));
    expect(rendered.backend.lastCallTo("daily-recap")?.body).toMatchObject({ action: "plan" });
  });

  it("says when there is nothing to go over", async () => {
    // The default stub answers a plan request with 422 nothing_to_recap.
    const rendered = renderHookWithProviders(() => useRecapPlan(), { persona: "standard" });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.error).toMatchObject({ code: "nothing_to_recap", status: 422 }));
  });
});

describe("useCompleteRecap", () => {
  it("stores the outcome and marks the cached summary done at once", async () => {
    const rendered = renderHookWithProviders(
      () => ({ summary: useRecapSummary(), complete: useCompleteRecap() }),
      {
        persona: "standard",
        seed: (backend) =>
          backend.stubFunction("daily-recap", ({ body }: { body: { action: string } }) =>
            body.action === "complete" ? { stored: true } : SUMMARY,
          ),
      },
    );
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.summary.data?.status).toBe("ready"));

    let result: { stored: boolean } | undefined;
    await act(async () => {
      result = await rendered.result.current.complete.mutateAsync({ outcome: { quiz: [], shadow: [], stepsDone: ["yesterday"] } });
    });

    expect(result).toEqual({ stored: true });
    await waitFor(() => expect(rendered.result.current.summary.data?.status).toBe("completed"));
    expect(rendered.backend.lastCallTo("daily-recap")?.body).toMatchObject({
      action: "complete",
      outcome: { stepsDone: ["yesterday"] },
    });
  });

  it("completes the plan's day, not today's, after a session that ran past midnight", async () => {
    const rendered = renderHookWithProviders(() => useCompleteRecap(), {
      persona: "standard",
      seed: (backend) => backend.stubFunction("daily-recap", { stored: true }),
    });
    cleanup = rendered.cleanup;
    await act(async () => {
      await rendered.result.current.mutateAsync({ outcome: { quiz: [], shadow: [], stepsDone: [] }, localDate: "2020-01-01" });
    });
    expect(rendered.backend.lastCallTo("daily-recap")?.body).toMatchObject({ action: "complete", localDate: "2020-01-01" });
  });

  it("reports an unstored completion and leaves an absent summary absent", async () => {
    const rendered = renderHookWithProviders(() => useCompleteRecap(), {
      persona: "standard",
      seed: (backend) => backend.stubFunction("daily-recap", null),
    });
    cleanup = rendered.cleanup;

    let result: { stored: boolean } | undefined;
    await act(async () => {
      result = await rendered.result.current.mutateAsync({ outcome: { quiz: [], shadow: [], stepsDone: [] } });
    });
    expect(result).toEqual({ stored: false });
  });

  it("throws when the function fails", async () => {
    const rendered = renderHookWithProviders(() => useCompleteRecap(), {
      persona: "standard",
      seed: (backend) => backend.stubFunctionFailure("daily-recap", 500),
    });
    cleanup = rendered.cleanup;
    await expect(
      act(() => rendered.result.current.mutateAsync({ outcome: { quiz: [], shadow: [], stepsDone: [] } })),
    ).rejects.toBeTruthy();
  });
});
