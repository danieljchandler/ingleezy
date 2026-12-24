import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DIALECTS, type Dialect } from "@/config";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { parseMemory } from "../../supabase/functions/_shared/learnerMemoryCore";

export interface TutorMemory {
  dialect: Dialect;
  /** The tutor's notes, in simple Arabic. */
  summary: string;
  openQuestions: string[];
  updatedAt: string;
}

const KEY = "tutor-memory";

/**
 * What the tutor remembers about the learner, one entry per dialect with notes
 * in it. The server writes it as they chat; here it can only be read and
 * deleted, and deleting removes the row, so the tutor starts with none.
 */
export function useTutorMemory() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  const query = useQuery({
    queryKey: [KEY, userId],
    enabled: !!userId,
    queryFn: async (): Promise<TutorMemory[]> => {
      const { data, error } = await supabase
        .from("learner_ai_memory")
        .select("dialect, summary, open_questions, turns_seen, turns_total, updated_at")
        .eq("user_id", userId!)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).flatMap((row) => {
        const dialect = DIALECTS.find((d) => d === row.dialect);
        const { summary, openQuestions } = parseMemory(row);
        // A row that only counts turns so far has nothing to show.
        if (!dialect || (!summary && openQuestions.length === 0)) return [];
        return [{ dialect, summary, openQuestions, updatedAt: row.updated_at }];
      });
    },
  });

  const { mutateAsync: clear, isPending: isClearing } = useMutation({
    /** One dialect's notes, or every one of them. */
    mutationFn: async (dialect?: Dialect) => {
      if (!userId) throw new Error("Must be logged in");
      const mine = supabase.from("learner_ai_memory").delete().eq("user_id", userId);
      const { error } = await (dialect ? mine.eq("dialect", dialect) : mine);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });

  return {
    memories: query.data ?? [],
    isLoading: authLoading || query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    clear: (dialect?: Dialect) => clear(dialect),
    isClearing,
  };
}
