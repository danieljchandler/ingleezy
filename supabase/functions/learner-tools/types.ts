import type { Dialect } from "../_shared/dialectHelpers.ts";

/** What a tool gets: who is asking, in which dialect, and the raw body. */
export interface ToolContext {
  userId: string;
  dialect: Dialect;
  cefr?: string;
  /** The request body as sent. Each tool validates its own fields. */
  body: Record<string, unknown>;
  req: Request;
}

/** One small AI tool. Adding one means a module here and a line in index.ts. */
export interface LearnerTool {
  /** Daily allowance, counted under `feature` in usage_counters. */
  cap: { feature: string; free: number; standard: number; allin: number };
  /** Staff only, for a tool that is not open to learners yet. */
  adminOnly?: boolean;
  /** Returns the JSON body of the answer; throw ToolError for a client mistake. */
  run(ctx: ToolContext): Promise<Record<string, unknown>>;
}

/** A refusal the learner can act on. `message` is shown as it is, so it is Arabic. */
export class ToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "ToolError";
  }
}
