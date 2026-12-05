import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, History, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useRecapSummary } from "@/hooks/useRecap";
import {
  dismissRecapNudge,
  isRecapNudgeDismissed,
  isRecapNudgeRoute,
  RECAP_TASK_ID,
  recapTitle,
  shouldShowRecapNudge,
} from "@/lib/recap";
import { isTaskCompletedToday } from "@/lib/todayCompletion";
import { shouldShowDock } from "@/components/shell/AppDock";
import { cn } from "@/lib/utils";

/**
 * The strip near the bottom of the screen that offers the day's recap.
 *
 * Mounted once at the app root, beside the onboarding tour, so it anchors to
 * the viewport on every page, including the feed that does not use AppShell.
 * It sits just above the dock, and shows for a signed-in learner on routes
 * where the dock shows (not over a video, a review session, a sign-in form or
 * a tutor session) once the summary has said there is something to go over.
 * It goes away for the day when the learner either does the recap or waves it
 * off.
 *
 * It fetches once per local day: the summary is cached for the day and the
 * query is off on the routes it would never show on.
 */
export function RecapNudge({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuth();
  const routeAllowed = shouldShowDock(pathname) && isRecapNudgeRoute(pathname);
  const { data: summary } = useRecapSummary({ enabled: isAuthenticated && routeAllowed });
  const [dismissedNow, setDismissedNow] = useState(false);
  const [completedToday, setCompletedToday] = useState(() => isTaskCompletedToday(RECAP_TASK_ID));
  // Read during render, not in an effect: an effect would let a strip
  // dismissed earlier today flash for a frame on every page.
  const dismissed = dismissedNow || (summary ? isRecapNudgeDismissed(summary.date) : false);

  // Done on another screen: the Today queue announces it.
  useEffect(() => {
    const refresh = () => setCompletedToday(isTaskCompletedToday(RECAP_TASK_ID));
    window.addEventListener("today:tasks-changed", refresh);
    return () => window.removeEventListener("today:tasks-changed", refresh);
  }, []);

  if (!summary || !shouldShowRecapNudge({ routeAllowed, isAuthenticated, summary, dismissed, completedToday })) {
    return null;
  }

  const dismiss = () => {
    dismissRecapNudge(summary.date);
    setDismissedNow(true);
  };

  return (
    <aside
      aria-label={recapTitle(summary.windowDays)}
      data-testid="recap-nudge"
      className={cn(
        // Above the floating dock (about 76px tall, 12px off the edge) and
        // under the modal layer. Centred with auto margins rather than a
        // translate: the arrival animation owns `transform`.
        "fixed inset-x-3 z-[45] mx-auto max-w-md sm:inset-x-4",
        "flex items-center gap-3 rounded-3xl border border-border bg-card p-3 text-card-foreground shadow-lg",
        "motion-safe:animate-fade-up",
        className,
      )}
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 100px)" }}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <History className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{summary.headline}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {summary.firstVideo ? `راجع «${summary.firstVideo}» وكلماتك مع المعلّم` : "راجعه مع المعلّم في خمس دقائق"}
        </span>
      </span>
      {/* A literal path rather than RECAP_PATH: the reachability guard reads
          links off the source, and this is the recap's way in. */}
      <Link
        to="/recap"
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-transform hover:scale-[1.03] active:scale-95"
      >
        راجع
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label="ليس الآن"
        className="-me-1 shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </aside>
  );
}
