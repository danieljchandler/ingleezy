import { type LearnerTool, ToolError } from "../types.ts";

export const monologuePrompts: LearnerTool = {
  cap: { feature: "monologue-prompts", free: 5, standard: 20, allin: 60 },
  run() {
    return Promise.reject(new ToolError("not_ready", "هذه الأداة غير جاهزة بعد.", 501));
  },
};

export const scoreMonologue: LearnerTool = {
  cap: { feature: "monologue", free: 3, standard: 10, allin: 30 },
  run() {
    return Promise.reject(new ToolError("not_ready", "هذه الأداة غير جاهزة بعد.", 501));
  },
};
