import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";

const mockRows: Array<Record<string, unknown>> = [];
const mockError: { current: { message: string } | null } = { current: null };

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const chain = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        eq: () => chain,
        in: () => chain,
        then: (resolve: (val: unknown) => void) =>
          resolve({ data: mockError.current ? null : mockRows, error: mockError.current }),
      };
      return chain;
    },
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

import { useCurriculumWordPool, useSavedPhrasePool, useSavedWordPool } from "@/hooks/useReviewQuizPool";

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe("useReviewQuizPool", () => {
  beforeEach(() => {
    mockRows.length = 0;
    mockError.current = null;
  });

  it("filters blank curriculum rows and maps word fields", async () => {
    mockRows.push(
      { word_arabic: "كتاب", word_english: "book", image_url: "/book.png", audio_url: "/book.mp3", dialect_module: "Gulf" },
      { word_arabic: "  ", word_english: "empty", dialect_module: "Gulf" },
    );
    const { result } = renderHook(() => useCurriculumWordPool("Gulf", false, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([
      { arabic: "كتاب", english: "book", imageUrl: "/book.png", audioUrl: "/book.mp3", dialect: "Gulf" },
    ]);
  });

  it("returns an empty array if saved word pool query errors", async () => {
    mockError.current = { message: "boom" };
    const { result } = renderHook(() => useSavedWordPool("Gulf", true, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });

  it("loads saved phrase pool entries", async () => {
    mockRows.push({ phrase_arabic: "صباح الخير", phrase_english: "good morning", dialect: "Egyptian" });
    const { result } = renderHook(() => useSavedPhrasePool("Egyptian", false, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([
      { arabic: "صباح الخير", english: "good morning", imageUrl: null, audioUrl: null, dialect: "Egyptian" },
    ]);
  });
});
