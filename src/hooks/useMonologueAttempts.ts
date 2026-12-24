import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export interface MonologueAttempt {
  id: string;
  created_at: string;
  prompt_text: string | null;
  duration_ms: number;
  metrics: unknown;
}

export const MONOLOGUE_ATTEMPTS_KEY = "monologue-attempts";

/** The learner's past takes, newest first. Written by the server, so there is nothing to save here. */
export function useMonologueAttempts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [MONOLOGUE_ATTEMPTS_KEY, user?.id],
    enabled: !!user,
    queryFn: async (): Promise<MonologueAttempt[]> => {
      const { data, error } = await supabase
        .from("monologue_attempts")
        .select("id, created_at, prompt_text, duration_ms, metrics")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });
}
