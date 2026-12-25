import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { addRound, type ContrastProgress, type RoundResult } from "@/lib/perceptionPairs";

type Rows = Record<string, ContrastProgress>;

/** Where a visitor's progress lives: on this device, until there is an account to keep it. */
const LOCAL_KEY = "ingleezy:sound-pairs";
const COLUMNS =
  "contrast_id, attempts, correct, seconds, completed_at, resurfaced_at, resurface_attempts, resurface_correct";

function readLocal(): Rows {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}");
    return value && typeof value === "object" ? (value as Rows) : {};
  } catch {
    return {};
  }
}

const byId = (rows: ContrastProgress[]): Rows => Object.fromEntries(rows.map((r) => [r.contrast_id, r]));

/** Progress through the sound pairs: one row per contrast. */
export function usePerceptionProgress() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const [local, setLocal] = useState(readLocal);
  const query = useQuery({
    queryKey: ["perception-progress", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Rows> => {
      const { data, error } = await supabase.from("user_perception_progress").select(COLUMNS).eq("user_id", user!.id);
      if (error) throw error;
      return byId(data);
    },
  });

  const recordRound = useCallback(
    async (round: RoundResult) => {
      const now = new Date();
      if (!user) {
        setLocal((rows) => {
          const next = { ...rows, [round.contrastId]: addRound(rows[round.contrastId], round, now) };
          try {
            localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
          } catch {
            // Private browsing: the progress lasts as long as the page.
          }
          return next;
        });
        return;
      }
      // Read again before adding: another device may have practised since.
      const { data, error } = await supabase
        .from("user_perception_progress")
        .select(COLUMNS)
        .eq("user_id", user.id)
        .eq("contrast_id", round.contrastId)
        .maybeSingle();
      if (error) throw error;
      const { error: failed } = await supabase
        .from("user_perception_progress")
        .upsert(
          { ...addRound(data ?? undefined, round, now), user_id: user.id, last_practiced_at: now.toISOString() },
          { onConflict: "user_id,contrast_id" },
        );
      if (failed) throw failed;
      await queryClient.invalidateQueries({ queryKey: ["perception-progress", user.id] });
    },
    [user, queryClient],
  );

  return {
    rows: user ? query.data : local,
    isLoading: authLoading || (!!user && query.isPending && !query.isError),
    isError: !!user && query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
    signedIn: !!user,
    recordRound,
  };
}
