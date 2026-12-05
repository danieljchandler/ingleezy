import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { resolveWeights, FSRS6_DEFAULT_WEIGHTS } from "@/lib/spacedRepetition";
import { PARAMETER_BOUNDS } from "@/lib/fsrsFit";

export interface FsrsWeightsState {
  weights: readonly number[] | null;
  fittedAt: string | null;
  reviews: number | null;
  isLoading: boolean;
}

export const FSRS_WEIGHTS_QUERY_KEY = "fsrs-weights";

export function useFsrsWeights(): FsrsWeightsState {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: [FSRS_WEIGHTS_QUERY_KEY, user?.id],
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Omit<FsrsWeightsState, "isLoading">> => {
      const none = { weights: null, fittedAt: null, reviews: null };
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("fsrs_weights, fsrs_weights_fitted_at, fsrs_weights_reviews")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error || !profile) return none;
      const raw = profile.fsrs_weights;
      const candidate = Array.isArray(raw)
        ? (raw as unknown[]).map((v) => (typeof v === "number" ? v : Number.NaN))
        : null;
      const resolved = candidate ? resolveWeights(candidate) : FSRS6_DEFAULT_WEIGHTS;
      const inBounds =
        candidate !== null &&
        resolved === candidate &&
        candidate.every(
          (v, i) => Number.isFinite(v) && v >= PARAMETER_BOUNDS[i][0] && v <= PARAMETER_BOUNDS[i][1],
        );
      const weights = inBounds ? candidate : null;
      return {
        weights,
        fittedAt: weights ? profile.fsrs_weights_fitted_at ?? null : null,
        reviews: weights ? profile.fsrs_weights_reviews ?? null : null,
      };
    },
  });
  return {
    weights: data?.weights ?? null,
    fittedAt: data?.fittedAt ?? null,
    reviews: data?.reviews ?? null,
    isLoading: !!user && isLoading,
  };
}
