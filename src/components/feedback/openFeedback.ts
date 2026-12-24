import { useEffect, useSyncExternalStore } from "react";

export const OPEN_FEEDBACK_EVENT = "ingleezy:open-feedback";

/** Open the feedback sheet from a page whose layout leaves no room for its floating button. */
export const openFeedback = () => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));

let menus = 0;
const listeners = new Set<() => void>();
const change = (by: number) => {
  menus += by;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Called by a menu that carries the feedback row itself: the floating button stands down while it is mounted. */
export const useFeedbackInMenu = () =>
  useEffect(() => {
    change(1);
    return () => change(-1);
  }, []);

export const useFeedbackIsInMenu = () => useSyncExternalStore(subscribe, () => menus > 0);
