/**
 * Turn a failed `supabase.functions.invoke` into what the learner should see.
 *
 * supabase-js reports every non-2xx with the same English sentence about a
 * status code. The real reason is in the response body (`{ error, message }`),
 * reachable through `error.context`:
 *
 *  - The daily cap (`error: "daily_limit_reached"`) becomes the upgrade toast,
 *    and the caller is told to stand down. Any other 429 is a vendor's rate
 *    limit, an ordinary failure and not a reason to sell a plan.
 *  - 401 becomes a sign-in prompt.
 *  - A `message` written in Arabic is for the learner and is shown. Anything
 *    else in the body (English text, keys, a provider's dump) is for logs.
 *
 * For staff pages that want the raw reason, use `readFunctionError`.
 */
import { showCapToastIfLimited } from "./handleCapResponse";
import { classifyQueryError } from "./queryErrors";

export interface InvokeFailure {
  /** The failure was the daily cap; the upgrade toast has already been shown. */
  capped: boolean;
  /** Learner-facing message for everything that is not a cap hit. */
  message: string;
  /** The body's stable `error` key, for a caller with its own words for one. */
  code: string | null;
}

export const SIGN_IN_MESSAGE = "سجّل الدخول لتستخدم هذه الميزة.";
export const GENERIC_INVOKE_FAILURE = "حدث خطأ. حاول من جديد.";
export const OFFLINE_INVOKE_FAILURE = "تعذّر الوصول إلى الخادم. تأكد من اتصالك وحاول من جديد.";
const CAP_MESSAGE = "بلغت حدّك المجاني اليوم.";
const CAP_ERROR_KEY = "daily_limit_reached";
/** Anything longer is not a message, whatever language it is in. */
const MAX_HUMAN_MESSAGE = 200;

const isForLearner = (text: unknown): text is string =>
  typeof text === "string" && text.length <= MAX_HUMAN_MESSAGE && /[\u0600-\u06FF]/.test(text) && !/[{}[\]]/.test(text);

async function bodyOf(error: unknown): Promise<{ status: number; body: { error?: unknown; message?: unknown } | null } | null> {
  const context = (error as { context?: unknown } | null | undefined)?.context;
  if (!context || typeof context !== "object" || !("status" in context)) return null;
  const response = context as Response;
  try {
    return { status: response.status, body: await response.clone().json() };
  } catch {
    return { status: response.status, body: null };
  }
}

export async function describeInvokeFailure(
  error: unknown,
  data?: unknown,
  fallback: string = GENERIC_INVOKE_FAILURE,
): Promise<InvokeFailure> {
  const response = await bodyOf(error);
  const code = typeof response?.body?.error === "string" ? response.body.error : null;

  // `showCapToastIfLimited` treats every 429 as the cap, because it cannot read
  // the body in time. Ask it only when the body agrees or cannot be read.
  if ((!response?.body || code === CAP_ERROR_KEY) && showCapToastIfLimited(error, data)) {
    return { capped: true, message: CAP_MESSAGE, code: CAP_ERROR_KEY };
  }
  if (response?.status === 401) return { capped: false, message: SIGN_IN_MESSAGE, code };
  for (const text of [response?.body?.message, response?.body?.error]) {
    if (isForLearner(text)) return { capped: false, message: text, code };
  }
  // No response at all: offline, DNS, a dropped connection.
  const unsent = (error as { name?: unknown } | null | undefined)?.name === "FunctionsFetchError";
  if (!response && error && (unsent || classifyQueryError(error) === "network")) {
    return { capped: false, message: OFFLINE_INVOKE_FAILURE, code };
  }
  return { capped: false, message: fallback, code };
}
