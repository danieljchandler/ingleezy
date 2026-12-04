import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSRSStats } from "@/hooks/useSRSStats";
import { useDesiredRetention } from "@/hooks/useDesiredRetention";
import { calibrationMultiplier } from "@/lib/spacedRepetition";
import { useFsrsWeights } from "@/hooks/useFsrsWeights";

const CALIBRATION_WINDOW_DAYS = 60;

/**
 * The learner's own FSRS interval correction (cold-start path when no fitted
 * weights exist yet).
 */
export function useFsrsCalibration(): number {
  const { user } = useAuth();
  const { data: stats } = useSRSStats();
  const desiredRetention = useDesiredRetention();
  const { weights } = useFsrsWeights();

  const statsRecent = stats as
    | { recentRetentionRate?: number; recentReviewedCount?: number }
    | undefined;
  const hasRecentFromStats =
    typeof statsRecent?.recentRetentionRate === "number" &&
    typeof statsRecent?.recentReviewedCount === "number";

  const { data: recentWindow } = useQuery({
    queryKey: ["fsrs-recent-retention", user?.id],
    enabled: !!user && !weights && !hasRecentFromStats && stats !== undefined,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<{ rate: number; count: number }> => {
      const cutoff = new Date(Date.now() - CALIBRATION_WINDOW_DAYS * 86_400_000).toISOString();
      const [wrRes, uvRes] = await Promise.all([
        supabase
          .from("word_reviews")
          .select("repetitions, lapses, last_reviewed_at, production_repetitions, production_lapses, production_last_reviewed_at")
          .eq("user_id", user!.id),
        supabase
          .from("user_vocabulary")
          .select("repetitions, lapses, last_reviewed_at, production_repetitions, production_lapses, production_last_reviewed_at")
          .eq("user_id", user!.id),
      ]);
      if (wrRes.error || uvRes.error) return { rate: 0, count: 0 };

      let successes = 0;
      let lapses = 0;
      const accumulate = (reps: number | null | undefined, l: number | null | undefined, at: string | null | undefined) => {
        if (!at || at < cutoff) return;
        successes += Math.max(0, reps ?? 0);
        lapses += Math.max(0, l ?? 0);
      };
      for (const row of [...(wrRes.data ?? []), ...(uvRes.data ?? [])]) {
        accumulate(row.repetitions, row.lapses, row.last_reviewed_at);
        accumulate(row.production_repetitions, row.production_lapses, row.production_last_reviewed_at);
      }
      const attempts = successes + lapses;
      if (attempts === 0) return { rate: 0, count: 0 };
      return {
        rate: Math.round((successes / attempts) * 100),
        count: successes,
      };
    },
  });

  if (weights) return 1;

  if (hasRecentFromStats) {
    return calibrationMultiplier(
      statsRecent!.recentRetentionRate! / 100,
      desiredRetention,
      statsRecent!.recentReviewedCount!,
    );
  }

  if (!stats || !recentWindow) return 1;
  return calibrationMultiplier(recentWindow.rate / 100, desiredRetention, recentWindow.count);
}
