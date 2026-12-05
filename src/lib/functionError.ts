/**
 * What an edge function actually said, rather than what supabase-js says.
 *
 * `supabase.functions.invoke` raises `FunctionsHttpError` with the fixed
 * message "Edge Function returned a non-2xx status code" for every non-2xx,
 * whatever the function put in its body. The response lives on
 * `error.context`; our functions answer `{ error }` or `{ message }`.
 */
export async function readFunctionError(error: unknown): Promise<string> {
  if (!error || typeof error !== "object") return String(error ?? "Unknown error");
  const ctx = (error as { context?: unknown }).context;
  if (ctx && typeof ctx === "object" && "status" in ctx) {
    const response = ctx as Response;
    try {
      const body = (await response.clone().json()) as { error?: unknown; message?: unknown };
      const detail = body?.error ?? body?.message;
      if (typeof detail === "string" && detail) return detail;
    } catch {
      /* not JSON: the status is still worth more than the generic message */
    }
    return `The server returned ${response.status}.`;
  }
  return (error as { message?: string }).message || "Unknown error";
}
