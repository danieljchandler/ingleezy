import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";

const updates: Array<{ table: string; fields: Record<string, unknown>; id: string }> = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      update: (fields: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          updates.push({ table, fields, id });
          return { error: null };
        },
      }),
    }),
  },
}));

import {
  buildSavedPhraseUpdate,
  buildSavedWordUpdate,
  useRateSavedPhrase,
  useRateSavedWord,
  type SavedPhraseSnapshot,
  type SavedWordSnapshot,
} from "@/hooks/useReviewSavedDecks";
import { savedRatingColumns } from "@/lib/reviewRatingFields";

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

const wordSnap: SavedWordSnapshot = {
  ease_factor: 0,
  difficulty: 5,
  interval_days: 0,
  repetitions: 0,
  next_review_at: "2026-12-01T00:00:00.000Z",
  last_reviewed_at: null,
  lapses: 0,
  production_ease_factor: 0,
  production_difficulty: 5,
  production_interval_days: 0,
  production_repetitions: 0,
  production_next_review_at: null,
  production_last_reviewed_at: null,
  production_lapses: 0,
  is_leech: false,
};

const phraseSnap: SavedPhraseSnapshot = {
  ease_factor: 0,
  difficulty: 5,
  interval_days: 0,
  repetitions: 0,
  next_review_at: "2026-12-01T00:00:00.000Z",
  last_reviewed_at: null,
  lapses: 0,
  is_leech: false,
};

describe("useReviewSavedDecks", () => {
  beforeEach(() => {
    updates.length = 0;
    savedRatingColumns.resetForTests();
    localStorage.clear();
  });

  it("unlocks production and stamps last_result on good first recognition rating", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");
    const update = buildSavedWordUpdate({
      card: wordSnap,
      rating: "good",
      side: "recognition",
      productionLocked: true,
      now,
    });
    expect(update.last_result).toBe("good");
    expect(update.last_result_at).toBe(now.toISOString());
    expect(update.production_next_review_at).toBe(now.toISOString());
  });

  it("writes saved phrase ratings and restores snapshot with cleared last_result on undo", async () => {
    const { result } = renderHook(() => useRateSavedPhrase(), { wrapper: wrapper() });
    await act(async () => {
      await result.current.rate.mutateAsync({ phraseId: "ph-1", card: phraseSnap, rating: "hard" });
    });
    expect(updates[0].table).toBe("user_phrases");
    expect(updates[0].fields.last_result).toBe("hard");

    await act(async () => {
      await result.current.restore.mutateAsync({ phraseId: "ph-1", snapshot: phraseSnap });
    });
    expect(updates[1].fields.last_result).toBeNull();
    expect(updates[1].fields.last_result_at).toBeNull();
  });

  it("leaves the due list of phrases alone, so the session's index still points at the next card", async () => {
    const qc = new QueryClient();
    const due = ["user-phrases-due", "user-1", "Gulf"];
    const count = ["user-phrases-due-count", "user-1", "Gulf"];
    qc.setQueryData(due, []);
    qc.setQueryData(count, { dueCount: 1, total: 1 });
    const { result } = renderHook(() => useRateSavedPhrase(), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children),
    });

    await act(async () => {
      await result.current.rate.mutateAsync({ phraseId: "ph-1", card: phraseSnap, rating: "good" });
      await result.current.restore.mutateAsync({ phraseId: "ph-1", snapshot: phraseSnap });
    });

    expect(qc.getQueryState(due)?.isInvalidated).toBe(false);
    expect(qc.getQueryState(count)?.isInvalidated).toBe(true);
  });

  it("builds production word update when side is production", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");
    const update = buildSavedWordUpdate({
      card: wordSnap,
      rating: "again",
      side: "production",
      now,
    });
    expect(update.production_lapses).toBe(1);
    expect(update.last_result).toBe("again");
  });

  it("marks phrase as leech once lapses reach threshold", () => {
    const update = buildSavedPhraseUpdate({
      card: { ...phraseSnap, lapses: 5 },
      rating: "again",
    });
    expect(update.lapses).toBe(6);
    expect(update.is_leech).toBe(true);
  });

  it("supports rate and restore mutations for saved words", async () => {
    const { result } = renderHook(() => useRateSavedWord(), { wrapper: wrapper() });
    await act(async () => {
      await result.current.rate.mutateAsync({ wordId: "w-1", card: wordSnap, rating: "easy", side: "recognition" });
    });
    expect(updates[0].table).toBe("user_vocabulary");
    expect(updates[0].fields.last_result).toBe("easy");
  });
});
