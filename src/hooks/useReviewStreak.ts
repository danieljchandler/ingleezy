import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { effectiveStreak, lastSevenDays, STREAK_COLUMNS, type StreakDay } from "@/lib/streak";

/**
 * The learner's streak, as Today and the clips feed show it.
 *
 * Same query key and the same columns as `StreakDisplay`, so both share one
 * cached row and one invalidation (`useAddXP`'s
 * `["review-streak"]`). The number is derived rather than read — see
 * `effectiveStreak` for why the stored count goes stale.
 */
export function useReviewStreak(): {
  days: number;
  week: StreakDay[];
  isLoading: boolean;
  /** The row could not be read: 0 days would be a claim, not a fact. */
  isError: boolean;
  refetch: () => void;
} {
  const { user } = useAuth();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["review-streak", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data: row, error } = await supabase
        .from("review_streaks")
        .select(STREAK_COLUMNS)
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return row;
    },
    enabled: !!user,
  });

  return { days: effectiveStreak(data), week: lastSevenDays(data), isLoading, isError, refetch: () => void refetch() };
}
