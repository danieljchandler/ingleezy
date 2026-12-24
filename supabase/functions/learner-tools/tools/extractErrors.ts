import { type LearnerTool, ToolError } from "../types.ts";

export const extractErrors: LearnerTool = {
  cap: { feature: "extract-errors", free: 5, standard: 20, allin: 60 },
  run() {
    return Promise.reject(new ToolError("not_ready", "هذه الأداة غير جاهزة بعد.", 501));
  },
};
