import { useEffect, useSyncExternalStore } from "react";

/**
 * A yes/no that is true while any component that raises it is mounted, for
 * parts of the shell that must make way for a page they do not contain.
 */
export function createMountFlag() {
  let raised = 0;
  const listeners = new Set<() => void>();
  const change = (by: number) => {
    raised += by;
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    useRaise: (active = true) =>
      useEffect(() => {
        if (!active) return;
        change(1);
        return () => change(-1);
      }, [active]),
    useIsRaised: () => useSyncExternalStore(subscribe, () => raised > 0),
  };
}

/** The bottom of the window holds the session's controls, so toasts go to the top. */
export const bottomBarFlag = createMountFlag();

/** A game or a challenge is under way on the Play page, which then puts its own header and tabs away. */
export const playingFlag = createMountFlag();
