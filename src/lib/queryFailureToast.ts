import { toast } from "sonner";
import { classifyQueryError } from "./queryErrors";

/**
 * One toast, not one per query, when the backend stops answering.
 *
 * Wired into the QueryClient's QueryCache so a page that folds a failed fetch
 * into an empty state still says *something* during an outage. A page can
 * fire a dozen queries at once, so the notice is rate-limited to one per
 * window and only for the kinds a learner can act on (network, server); a 401
 * is handled by the page or the auth flow, and a 4xx is the page's own bug to
 * show. Ported from Hikaya (H9), copy in simple MSA like the rest of the chrome.
 */
const WINDOW_MS = 30_000;
let lastShownAt = 0;

export const QUERY_FAILURE_COPY = {
  network: "أنت غير متصل، أو لا يمكن الوصول إلى الخادم",
  server: "حدثت مشكلة في الخادم",
  description: "قد تنقص بعض أجزاء هذه الصفحة. حدّث الصفحة أو حاول بعد قليل.",
} as const;

export function notifyQueryFailure(error: unknown, now: number = Date.now()): boolean {
  const kind = classifyQueryError(error);
  if (kind !== "network" && kind !== "server") return false;
  if (now - lastShownAt < WINDOW_MS) return false;
  lastShownAt = now;
  toast.error(kind === "network" ? QUERY_FAILURE_COPY.network : QUERY_FAILURE_COPY.server, {
    description: QUERY_FAILURE_COPY.description,
    id: "query-failure",
  });
  return true;
}

/** Test seam: forget the last notice so the next failure shows again. */
export function resetQueryFailureNotice() {
  lastShownAt = 0;
}
