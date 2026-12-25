import { supabase } from "@/integrations/supabase/client";
import { showCapToastIfLimited } from "@/lib/handleCapResponse";

/** The actions `learner-tools` answers. Keep in step with its TOOLS map. */
export type LearnerToolAction =
  | "camera_words"
  | "chunk_coach"
  | "extract_errors"
  | "mistake_drill"
  | "mnemonic_image"
  | "monologue_prompts"
  | "record_mistake_drill"
  | "score_monologue";

export class LearnerToolError extends Error {
  constructor(
    /** The function's error code: "tool_failed", "daily_limit_reached", or the tool's own. */
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "LearnerToolError";
  }
}

/** The request got no answer at all. */
const NO_ANSWER = "تعذّر الاتصال. تحقّق من الإنترنت وحاول مرة أخرى.";
/** The function answered that it failed, which the learner's connection has no part in. */
const OUR_SIDE = "المشكلة عندنا. حاول مرة أخرى بعد قليل.";

/**
 * Call one of the small AI tools.
 *
 * Throws a LearnerToolError whose message can be shown as it is. A daily limit
 * has already raised its own toast by then (`code` is "daily_limit_reached").
 */
export async function callLearnerTool<T>(action: LearnerToolAction, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("learner-tools", { body: { ...body, action } });
  if (showCapToastIfLimited(error, data)) throw new LearnerToolError("daily_limit_reached", "بلغت حدّك المجاني اليوم.");
  if (error) {
    const response = (error as { context?: unknown }).context;
    let detail: { error?: unknown; message?: unknown } = {};
    if (response instanceof Response) detail = await response.clone().json().catch(() => ({}));
    throw new LearnerToolError(
      typeof detail.error === "string" ? detail.error : "tool_failed",
      typeof detail.message === "string" ? detail.message : response instanceof Response ? OUR_SIDE : NO_ANSWER,
    );
  }
  return data as T;
}
