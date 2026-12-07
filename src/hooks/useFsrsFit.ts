import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { FSRS_WEIGHTS_QUERY_KEY } from "@/hooks/useFsrsWeights";
import { fitFromLog, MIN_REVIEWS_TO_FIT, type FitResult, type ReviewLogRow } from "@/lib/fsrsFit";
import { storedFit } from "@/lib/fsrsStore";
import { optionalColumns } from "@/lib/reviewOptionalColumns";

export interface FsrsFitState {
  reviewCount: number | null;
  eligible: boolean;
  isCounting: boolean;
  isFitting: boolean;
  result: FitResult | null;
  error: string | null;
  fit: () => Promise<FitResult | null>;
}

const REVIEW_LOG_SELECT = "deck, card_id, direction, rating, reviewed_at, elapsed_days";
const reviewLogColumns = optionalColumns("ingleezy:review-log-repetitions-missing-until", ["repetitions_before"]);
const PAGE_SIZE = 1000;

export async function fetchAllReviewLogPages<T = ReviewLogRow>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

export function useFsrsFit(): FsrsFitState {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [isFitting, setIsFitting] = useState(false);
  const [result, setResult] = useState<FitResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const count = useQuery({
    queryKey: ["review-log-count", user?.id],
    enabled: !!user,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<number> => {
      const { count: n, error: e } = await supabase
        .from("review_log")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .not("rating", "is", null);
      if (e) throw e;
      return n ?? 0;
    },
  });

  const fit = useCallback(async (): Promise<FitResult | null> => {
    if (!user) return null;
    setIsFitting(true);
    setError(null);
    try {
      const read = (withRepetitions: boolean) =>
        fetchAllReviewLogPages((from, to) =>
          supabase
            .from("review_log")
            .select(withRepetitions ? `${REVIEW_LOG_SELECT}, repetitions_before` : REVIEW_LOG_SELECT)
            .eq("user_id", user.id)
            .order("reviewed_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        );
      let rows: ReviewLogRow[];
      if (reviewLogColumns.available()) {
        try {
          rows = await read(true);
        } catch (e) {
          if (!reviewLogColumns.isMissing(e as { code?: string; message?: string })) throw e;
          reviewLogColumns.markMissing();
          rows = await read(false);
        }
      } else {
        rows = await read(false);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      const outcome = fitFromLog(rows);
      if (outcome.status === "fitted" && outcome.weights) {
        const { error: e } = await supabase
          .from("profiles")
          .update({
            fsrs_weights: storedFit(outcome.weights),
            fsrs_weights_fitted_at: new Date().toISOString(),
            fsrs_weights_reviews: outcome.reviews,
          })
          .eq("user_id", user.id);
        if (e) throw e;
        await qc.invalidateQueries({ queryKey: [FSRS_WEIGHTS_QUERY_KEY] });
      }
      setResult(outcome);
      return outcome;
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّرت الملاءمة");
      return null;
    } finally {
      setIsFitting(false);
    }
  }, [user, qc]);

  const reviewCount = count.data ?? null;
  return {
    reviewCount,
    eligible: (reviewCount ?? 0) >= MIN_REVIEWS_TO_FIT,
    isCounting: !!user && count.isLoading,
    isFitting,
    result,
    error,
    fit,
  };
}
