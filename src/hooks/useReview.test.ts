import { describe, expect, it, vi, beforeEach } from "vitest";

const writes: Array<{ table: string; op: string; fields: Record<string, unknown> }> = [];
const rpcCalls: Array<{ fn: string; args: unknown }> = [];
const nextError: { current: { code?: string; message?: string } | null } = { current: null };

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      update: (fields: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          writes.push({ table, op: `update:${id}`, fields });
          const err = nextError.current;
          nextError.current = null;
          return { error: err };
        },
      }),
      insert: async (fields: Record<string, unknown>) => {
        writes.push({ table, op: "insert", fields });
        const err = nextError.current;
        nextError.current = null;
        return { error: err };
      },
      upsert: async (fields: Record<string, unknown>) => {
        writes.push({ table, op: "upsert", fields });
        const err = nextError.current;
        nextError.current = null;
        return { error: err };
      },
    }),
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      return { data: null, error: null };
    },
  },
}));

vi.mock("@/hooks/useGamification", () => ({
  useAddXP: () => ({ mutate: vi.fn() }),
  useIncrementReviews: () => ({ mutateAsync: vi.fn(async () => undefined) }),
  useCheckAchievements: () => ({ mutate: vi.fn() }),
}));

import { buildReviewUpdate, dueWordsKey, submitRatingToServer } from "@/hooks/useReview";
import { resetQuizColumnsForTests } from "@/lib/quizRatingFields";

describe("useReview", () => {
  beforeEach(() => {
    writes.length = 0;
    rpcCalls.length = 0;
    nextError.current = null;
    localStorage.clear();
    resetQuizColumnsForTests();
  });

  it("includes last_result on recognition and production updates", () => {
    const rec = buildReviewUpdate("hard", "recognition", null, new Date("2026-12-04T08:00:00Z"));
    expect(rec.update.last_result).toBe("hard");
  });

  it("falls back cleanly when quiz columns are missing on live DB", async () => {
    nextError.current = { code: "PGRST204", message: "Could not find the 'last_quiz_format' column" };
    await submitRatingToServer("u1", "w1", "good", null, "recognition", { desiredRetention: 0.9 }, { format: "meaning", step: 1 });
    expect(writes).toHaveLength(2);
    expect(writes[0].fields.last_quiz_format).toBe("meaning");
    expect(writes[1].fields).not.toHaveProperty("last_quiz_format");
    expect(rpcCalls).toEqual([{ fn: "increment_new_card_count", args: { _amount: 1 } }]);
  });

  it("separates query keys by holdProductionBelow and bossFirst", () => {
    expect(dueWordsKey("u1", false, "Gulf", 5)).not.toEqual(
      dueWordsKey("u1", false, "Gulf", 5, { holdProductionBelow: 3, bossFirst: true }),
    );
  });

  it("upserts and skips new-card budget increment when currentReview has blank id (relearn snapshot)", async () => {
    await submitRatingToServer(
      "u1",
      "w1",
      "good",
      {
        id: "",
        user_id: "u1",
        word_id: "w1",
        ease_factor: 0.4,
        interval_days: 0,
        repetitions: 0,
        last_reviewed_at: "2026-12-04T08:00:00Z",
        next_review_at: "2026-12-04T08:01:00Z",
      },
      "recognition",
      { desiredRetention: 0.9 },
    );

    expect(writes).toHaveLength(1);
    expect(writes[0].op).toBe("upsert");
    expect(rpcCalls).toEqual([]);
  });
});
