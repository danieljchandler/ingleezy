import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";

/**
 * How long the end of a list waits before showing a slower-checking indicator
 * with a manual exit option.
 */
export const LIST_WAIT_MS = 4000;

const subscribeOnline = (notify: () => void) => onlineManager.subscribe(notify);

type Refetch = () => Promise<{ isError: boolean }>;

/**
 * Coordinates end-of-session list refetch on My Words and My Phrases so a just-rated
 * card isn't left interactive while the next due batch loads or if refetch fails.
 */
export function useReviewEndOfListCheck(waitMs: number = LIST_WAIT_MS) {
  const [phase, setPhase] = useState<"idle" | "checking" | "failed">("idle");
  const [stillChecking, setStillChecking] = useState(false);
  const online = useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline(), () => true);
  const latest = useRef(0);
  const waited = useRef<number | undefined>(undefined);
  const last = useRef<{ refetch: Refetch; onLoaded: () => void } | null>(null);

  useEffect(
    () => () => {
      latest.current += 1;
      window.clearTimeout(waited.current);
    },
    [],
  );

  const run = useCallback(
    async (refetch: Refetch, onLoaded: () => void): Promise<boolean> => {
      const id = ++latest.current;
      last.current = { refetch, onLoaded };
      setPhase("checking");
      setStillChecking(false);
      window.clearTimeout(waited.current);
      waited.current = window.setTimeout(() => setStillChecking(true), waitMs);

      let loaded = false;
      try {
        loaded = !(await refetch()).isError;
        if (loaded && id === latest.current) onLoaded();
      } catch {
        loaded = false;
      }
      if (id !== latest.current) return loaded;
      window.clearTimeout(waited.current);
      setStillChecking(false);
      setPhase(loaded ? "idle" : "failed");
      return loaded;
    },
    [waitMs],
  );

  const retry = useCallback(
    () => (last.current ? run(last.current.refetch, last.current.onLoaded) : Promise.resolve(false)),
    [run],
  );

  return { checking: phase !== "idle", failed: phase === "failed", stillChecking, online, run, retry };
}
