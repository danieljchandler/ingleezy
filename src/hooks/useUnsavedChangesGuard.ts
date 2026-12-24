import { useCallback, useEffect, useState } from "react";

/**
 * Holds a learner on a page with unsaved edits until they say to leave.
 *
 * The app runs on <BrowserRouter>, which has no `useBlocker`, so this catches
 * the two ways off a page that matter on a phone: tapping an in-app link (the
 * dock, a back arrow, a tile) and closing or reloading the tab. A link tap is
 * stopped in the capture phase, before React Router's own handler, and its
 * address is held in `pendingHref` for the page to ask about; `leave()` is the
 * page's "Leave anyway". Closing the tab gets the browser's own prompt. The
 * browser back gesture is not caught (that needs a data router).
 */
export function useUnsavedChangesGuard(when: boolean, go: (href: string) => void) {
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    if (!when) return;

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers want a returnValue to show the prompt.
      e.returnValue = "";
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // An in-page link (the section index's #anchors) is not leaving.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(`${url.pathname}${url.search}${url.hash}`);
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [when]);

  const stay = useCallback(() => setPendingHref(null), []);
  const leave = useCallback(() => {
    if (pendingHref) go(pendingHref);
    setPendingHref(null);
  }, [go, pendingHref]);

  return { pendingHref, stay, leave };
}
