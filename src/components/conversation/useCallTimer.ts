import { useEffect, useState } from "react";

/** Seconds the current call has been up. Holds its last value once it ends. */
export function useCallTimer(live: boolean): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!live) return;
    const started = Date.now();
    setSeconds(0);
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [live]);
  return seconds;
}

/** 75 → "1:15" */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
