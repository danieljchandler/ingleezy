const KEY = "ingleezy:explainIn";

/** Arabic explanations and word meanings: in the learner's dialect, or in simple Fusha. Kept on the device. */
export type ExplainIn = "dialect" | "fusha";

export function readExplainIn(): ExplainIn {
  try {
    return localStorage.getItem(KEY) === "fusha" ? "fusha" : "dialect";
  } catch {
    return "dialect";
  }
}

export function keepExplainIn(value: ExplainIn): void {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* holds for this screen */
  }
}
