import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders, TEST_USER_ID } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { useTutorMemory } from "./useTutorMemory";

/** What the tutor remembers, as Settings shows and clears it. */

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const OTHER = "00000000-0000-4000-8000-000000000009";

const row = (over: Record<string, unknown> = {}) => ({
  user_id: TEST_USER_ID,
  dialect: "Gulf",
  summary: "يخلط بين since و for.",
  open_questions: ["متى نستخدم the؟"],
  turns_seen: 6,
  turns_total: 7,
  updated_at: "2026-12-20T10:00:00Z",
  ...over,
});

function render(rows: Record<string, unknown>[], also?: (backend: SupabaseBackend) => void) {
  const harness = renderHookWithProviders(() => useTutorMemory(), {
    persona: "free",
    seed: (backend) => {
      backend.db.seed("learner_ai_memory", rows);
      also?.(backend);
    },
  });
  cleanup = harness.cleanup;
  return harness;
}

describe("useTutorMemory", () => {
  it("lists the learner's own notes, latest first, leaving out rows that only count turns", async () => {
    const { result } = render([
      row(),
      row({ dialect: "Egyptian", summary: "يفضّل الأمثلة.", open_questions: [], updated_at: "2026-12-22T10:00:00Z" }),
      row({ dialect: "Yemeni", summary: "", open_questions: [] }),
      row({ user_id: OTHER, summary: "لغيره" }),
    ]);

    await waitFor(() => expect(result.current.memories).toHaveLength(2));
    expect(result.current.memories.map((m) => m.dialect)).toEqual(["Egyptian", "Gulf"]);
    expect(result.current.memories[1]).toMatchObject({
      summary: "يخلط بين since و for.",
      openQuestions: ["متى نستخدم the؟"],
    });
  });

  it("deletes one dialect's row, and only that one", async () => {
    const { result, backend } = render([row(), row({ dialect: "Egyptian" }), row({ user_id: OTHER })]);
    await waitFor(() => expect(result.current.memories).toHaveLength(2));

    await act(() => result.current.clear("Gulf"));

    const left = backend.db.rows("learner_ai_memory");
    expect(left.map((r) => [r.user_id, r.dialect])).toEqual([
      [TEST_USER_ID, "Egyptian"],
      [OTHER, "Gulf"],
    ]);
    await waitFor(() => expect(result.current.memories.map((m) => m.dialect)).toEqual(["Egyptian"]));
  });

  it("deletes everything of the learner's when no dialect is named", async () => {
    const { result, backend } = render([row(), row({ dialect: "Egyptian" }), row({ user_id: OTHER })]);
    await waitFor(() => expect(result.current.memories).toHaveLength(2));

    await act(() => result.current.clear());

    expect(backend.db.rows("learner_ai_memory").map((r) => r.user_id)).toEqual([OTHER]);
    await waitFor(() => expect(result.current.memories).toEqual([]));
  });

  it("rejects when a delete did not happen, and keeps showing the notes", async () => {
    const { result, backend } = render([row()]);
    await waitFor(() => expect(result.current.memories).toHaveLength(1));

    backend.db.failWrites("learner_ai_memory", 500);
    let failure: unknown;
    await act(async () => {
      failure = await result.current.clear().catch((err: unknown) => err);
    });

    expect(failure).toBeTruthy();
    expect(backend.db.rows("learner_ai_memory")).toHaveLength(1);
    expect(result.current.memories).toHaveLength(1);
  });

  it("says a failed read is one, instead of showing no notes", async () => {
    const { result } = render([row()], (backend) => backend.db.failAlways("learner_ai_memory", 500));

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
