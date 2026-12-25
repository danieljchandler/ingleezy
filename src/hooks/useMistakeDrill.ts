import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DrillCard, DrillResult } from "../../supabase/functions/_shared/mistakeDrillCore";
import { GRAMMAR_MASTERY_KEY } from "@/hooks/useGrammarMastery";
import { LEARNER_ERRORS_KEY } from "@/hooks/useLearnerErrors";
import { callLearnerTool } from "@/lib/learnerTools";

/** A drill made from the learner's own written mistakes. Empty when none of them can be drilled. */
export const useStartMistakeDrill = (dialect: string) =>
  useMutation({
    mutationFn: async () => (await callLearnerTool<{ cards?: DrillCard[] }>("mistake_drill", { dialect })).cards ?? [],
  });

/**
 * What the learner wrote, sent once. The server marks it again and clears what
 * was right, so the list and the grammar marks are read afresh afterwards.
 */
export const useRecordMistakeDrill = (dialect: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (results: DrillResult[]) =>
      callLearnerTool<{ resolved: number; missed: number }>("record_mistake_drill", { dialect, results }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [LEARNER_ERRORS_KEY] });
      void queryClient.invalidateQueries({ queryKey: [GRAMMAR_MASTERY_KEY] });
    },
  });
};
