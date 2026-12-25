import { useCallback, useState } from "react";

const KEY = "ingleezy:explainIn";

export type ExplainIn = "dialect" | "fusha";

function read(): ExplainIn {
  try {
    return localStorage.getItem(KEY) === "fusha" ? "fusha" : "dialect";
  } catch {
    return "dialect";
  }
}

/** Whether lessons explain in the learner's dialect or in Fusha. Asked once, then remembered here. */
export function useExplainIn(): [ExplainIn, (value: ExplainIn) => void] {
  const [value, setValue] = useState(read);
  const change = useCallback((next: ExplainIn) => {
    setValue(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* holds for this screen */
    }
  }, []);
  return [value, change];
}
