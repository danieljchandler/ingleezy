import { useLayoutEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { isAskAiFabHiddenRoute } from "@/lib/assistantRoutes";

/*
 * The dock carries Ask in its middle slot, and pages with a sticky bottom bar
 * need the corner, so either can ask the floating button to step aside. A
 * counter rather than a flag, so two of them cannot un-hide each other.
 */
let suppressors = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const notify = () => listeners.forEach((fn) => fn());

/** Hides the floating Ask AI button while `active` is true and the caller is mounted. */
export function useHideAskAiFab(active = true) {
  // A layout effect, so the button is gone before the frame that first shows
  // the dock; otherwise both paint together for a frame.
  useLayoutEffect(() => {
    if (!active) return;
    suppressors += 1;
    notify();
    return () => {
      suppressors -= 1;
      notify();
    };
  }, [active]);
}

/** Whether the floating button is on screen. AppShell reads the same answer to leave room for it. */
export function useAskAiFabVisible() {
  const { isOpen } = useAiAssistant();
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuth();
  const suppressed = useSyncExternalStore(subscribe, () => suppressors > 0, () => false);
  return isAuthenticated && !isOpen && !suppressed && !isAskAiFabHiddenRoute(pathname);
}
