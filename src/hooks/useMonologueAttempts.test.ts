import { waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TEST_USER_ID } from "@/test/support/factories";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useMonologueAttempts } from "./useMonologueAttempts";

const attempt = (id: string, user_id: string, created_at: string) => ({
  id, user_id, created_at, prompt_text: "Tell me about your morning.", duration_ms: 42_000,
  transcript: "I wake up early", word_count: 4, dialect: "Gulf", asr_provider: "deepgram", timings_available: true, metrics: {},
});

describe("useMonologueAttempts", () => {
  it("lists the learner's own takes, newest first", async () => {
    const { result } = renderHookWithProviders(() => useMonologueAttempts(), {
      persona: "free",
      seed: (b) =>
        b.db.seed("monologue_attempts", [
          attempt("older", TEST_USER_ID, "2026-12-01T08:00:00Z"),
          attempt("newer", TEST_USER_ID, "2026-12-02T08:00:00Z"),
          attempt("theirs", "99999999-0000-4000-8000-000000000000", "2026-12-03T08:00:00Z"),
        ]),
    });
    await waitFor(() => expect(result.current.data?.map((a) => a.id)).toEqual(["newer", "older"]));
  });

  it("asks for nothing when signed out", () => {
    const { result } = renderHookWithProviders(() => useMonologueAttempts(), { persona: "anonymous" });
    expect(result.current.fetchStatus).toBe("idle");
  });
});
