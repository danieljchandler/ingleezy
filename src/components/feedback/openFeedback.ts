import { createMountFlag } from "@/lib/mountFlag";

export const OPEN_FEEDBACK_EVENT = "ingleezy:open-feedback";

/** Open the feedback sheet from a page whose layout leaves no room for its floating button. */
export const openFeedback = () => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));

/** Raised by a menu that carries the feedback row itself: the floating button stands down while it is mounted. */
export const feedbackInMenuFlag = createMountFlag();
