/**
 * Why an AI call did not answer, in words for the learner.
 *
 * The edge functions explain themselves in English, for logs. What a learner
 * can act on is less: the free allowance is used up, or it did not work and
 * can be tried again.
 */
export type AiFailure =
  /** `signIn`: a visitor's allowance, which a free account extends. */
  | { kind: "cap"; signIn: boolean }
  | { kind: "error"; text: string };

export const NO_REPLY = "لم يصل الرد. تحقّق من اتصالك ثم أعد المحاولة.";

/** A live call's error as shown: the browser's own "Failed to fetch" says nothing a learner can use. */
export const callErrorText = (message: string): string =>
  /^(?:TypeError: )?(?:failed to fetch|load failed|networkerror\b.*)$/i.test(message.trim())
    ? "تعذّر الاتصال. تحقّق من الإنترنت وحاول مرة أخرى."
    : message;

/** A 429 from our own daily cap, as opposed to a provider that is briefly busy. */
function dailyCap(body: unknown): { signIn: boolean } | null {
  const b = body as { error?: string; limit?: number; upgrade_url?: string } | null | undefined;
  if (b?.error !== "daily_limit_reached" && typeof b?.limit !== "number") return null;
  return { signIn: b.upgrade_url === "/auth" };
}

/** From a response's status and body. Status 0 is a request that never got one. */
export function aiFailure(status: number, body?: unknown): AiFailure {
  const cap = status === 429 ? dailyCap(body) : null;
  if (cap) return { kind: "cap", ...cap };
  const text =
    status === 429
      ? "المعلّم مشغول الآن. حاول بعد لحظات."
      : status === 402
        ? "المعلّم غير متاح الآن. حاول لاحقاً."
        : status === 401
          ? "انتهت جلستك. سجّل دخولك من جديد لتكمل."
          : NO_REPLY;
  return { kind: "error", text };
}

/** From whatever `supabase.functions.invoke` gave as its error: the response is on `context`. */
export async function invokeFailure(error: unknown): Promise<AiFailure> {
  const response = (error as { context?: unknown } | null)?.context;
  if (!(response instanceof Response)) return aiFailure(0);
  const body = await response
    .clone()
    .json()
    .catch(() => null);
  return aiFailure(response.status, body);
}
