import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { CTestOutcome, PassageScore } from "@/lib/cTest";

export interface CTestResult {
  id: string;
  score: number;
  taken_at: string;
  detail: unknown;
}

/** Past reading checks, newest first, and saving a new one. The level the lessons use is never touched. */
export function useCTestResults() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["c-test-results", user?.id];

  const past = useQuery({
    queryKey,
    enabled: !!user,
    queryFn: async (): Promise<CTestResult[]> => {
      const { data, error } = await supabase
        .from("c_test_results")
        .select("id, score, taken_at, detail")
        .eq("user_id", user!.id)
        .order("taken_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data;
    },
  });

  const save = useMutation({
    mutationFn: async ({ outcome, scores }: { outcome: CTestOutcome; scores: PassageScore[] }) => {
      if (!user) throw new Error("Not signed in");
      const { error } = await supabase.from("c_test_results").insert({
        user_id: user.id,
        score: outcome.score,
        detail: {
          level: outcome.level,
          passages: scores.map(({ level, correct, total }) => ({ level, correct, total })),
        },
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  return { past, save };
}

/** The level stored with a result, read defensively. */
export function resultLevel(detail: unknown): string | null {
  const level = detail && typeof detail === "object" ? (detail as { level?: unknown }).level : null;
  return typeof level === "string" ? level : null;
}
