import { useCallback, useState } from "react";
import { keepExplainIn, readExplainIn, type ExplainIn } from "@/lib/explainIn";

export type { ExplainIn };

/** Whether lessons explain in the learner's dialect or in Fusha. Asked once, then remembered here. */
export function useExplainIn(): [ExplainIn, (value: ExplainIn) => void] {
  const [value, setValue] = useState(readExplainIn);
  const change = useCallback((next: ExplainIn) => {
    setValue(next);
    keepExplainIn(next);
  }, []);
  return [value, change];
}
