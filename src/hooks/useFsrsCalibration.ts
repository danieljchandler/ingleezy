import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSRSStats } from "@/hooks/useSRSStats";
import { useDesiredRetention } from "@/hooks/useDesiredRetention";
import { calibrationMultiplier } from "@/lib/spacedRepetition";
import { useFsrsWeights } from "@/hooks/useFsrsWeights";
import { fetchAllReviewLogPages } from "@/hooks/useFsrsFit";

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
      try {
        const rows = await fetchAllReviewLogPages<{ id: string; rating: string | null }>((from, to) =>
          supabase
            .from("review_log")
            .select("id, rating")
            .eq("user_id", user!.id)
            .gte("reviewed_at", cutoff)
            .not("rating", "is", null)
            .order("id", { ascending: true })
            .range(from, to),
        );
        const attempts = rows.length;
        if (attempts === 0) return { rate: 0, count: 0 };
        const successes = rows.filter((r) => r.rating !== "again").length;
        return {
          rate: Math.round((successes / attempts) * 100),
          count: attempts,
        };
      } catch {
        return { rate: 0, count: 0 };
      }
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
