import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { shouldShowDock } from "@/components/shell/AppDock";
import type { DomTranslation } from "@/lib/i18n/domTranslator";
import { cn } from "@/lib/utils";

interface Reveal {
  arabic: string;
  top: number;
  left: number;
  width: number;
}

// Walk up from the tapped node to the nearest element whose words were
// translated, so tapping the padding of a button still finds its label.
function findTranslated(start: Element | null, translation: DomTranslation): Element | null {
  let el = start;
  for (let depth = 0; el && depth < 6; depth++, el = el.parentElement) {
    if (el === document.body || el === document.documentElement) return null;
    if (translation.isTranslated(el)) return el;
  }
  return null;
}

/**
 * Hybrid mode's help: the interface is in English, and the "ع" button lets the
 * learner see the Arabic of anything they don't understand.
 *
 * Press ع → "tap mode": the next taps don't press buttons or follow links;
 * each one shows the Arabic of what was tapped in a bubble beside it. "Whole
 * page" flips everything back to Arabic until pressed again. Done (or ع again)
 * returns to normal.
 *
 * Written in English with Arabic beside it, and kept out of the translation
 * layer (`data-no-translate`), because this is the one control that has to
 * make sense to someone who can't read the other language yet.
 */
export function HybridHelper({
  translation,
  paused,
  onPausedChange,
}: {
  translation: DomTranslation | null;
  paused: boolean;
  onPausedChange: (paused: boolean) => void;
}) {
  const { pathname } = useLocation();
  const [picking, setPicking] = useState(false);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [missed, setMissed] = useState(false);
  const uiRef = useRef<HTMLDivElement>(null);

  const finish = useCallback(() => {
    setPicking(false);
    setReveal(null);
    setMissed(false);
  }, []);

  useEffect(() => {
    finish();
  }, [pathname, finish]);

  useEffect(() => {
    if (!picking || !translation) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target && uiRef.current?.contains(target)) return;
      event.preventDefault();
      event.stopPropagation();
      const el = findTranslated(target, translation);
      const arabic = el ? translation.originalText(el) : "";
      if (!el || !arabic) {
        setReveal(null);
        setMissed(true);
        return;
      }
      const rect = el.getBoundingClientRect();
      setMissed(false);
      setReveal({ arabic, top: rect.bottom + 8, left: rect.left, width: rect.width });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
    };
    // Menus and selects open on pointerdown, not click: keep those from firing too.
    const swallow = (event: Event) => {
      const target = event.target as Element | null;
      if (target && uiRef.current?.contains(target)) return;
      event.stopPropagation();
    };
    // Capture phase, so the tap is ours before any button or link sees it.
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerdown", swallow, true);
    document.addEventListener("mousedown", swallow, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", swallow, true);
      document.removeEventListener("mousedown", swallow, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [picking, translation, finish]);

  const ownsItsBottom = !shouldShowDock(pathname);
  const bubbleLeft = reveal
    ? Math.max(12, Math.min(reveal.left, window.innerWidth - Math.min(320, window.innerWidth - 24) - 12))
    : 0;
  const bubbleTop = reveal ? Math.min(reveal.top, window.innerHeight - 140) : 0;

  return (
    <div ref={uiRef} data-no-translate data-feedback-ignore="true">
      {(picking || paused) && (
        <div
          role="status"
          className="fixed inset-x-3 top-3 z-[60] mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-foreground px-3 py-2 text-background shadow-elegant"
        >
          <div className="min-w-0 flex-1 text-sm leading-snug">
            {paused ? (
              <>
                <p className="font-medium">Showing the page in Arabic</p>
                <p dir="rtl" className="font-arabic text-xs opacity-80">الصفحة معروضة بالعربية</p>
              </>
            ) : missed ? (
              <>
                <p className="font-medium">Nothing to translate there. Try tapping the words.</p>
                <p dir="rtl" className="font-arabic text-xs opacity-80">لا توجد ترجمة هنا. اضغط على الكلمات نفسها.</p>
              </>
            ) : (
              <>
                <p className="font-medium">Tap any text to see it in Arabic</p>
                <p dir="rtl" className="font-arabic text-xs opacity-80">اضغط على أي نص لترى معناه بالعربية</p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setReveal(null);
              onPausedChange(!paused);
            }}
            className="shrink-0 rounded-full border border-background/30 px-3 py-1.5 text-xs font-semibold"
          >
            {paused ? "English" : "Whole page · كل الصفحة"}
          </button>
          <button
            type="button"
            onClick={() => {
              finish();
              onPausedChange(false);
            }}
            className="shrink-0 rounded-full bg-background px-3 py-1.5 text-xs font-semibold text-foreground"
          >
            Done
          </button>
        </div>
      )}

      {reveal && (
        <div
          role="tooltip"
          className="fixed z-[60] w-[min(320px,calc(100vw-24px))] rounded-2xl border border-primary/30 bg-card p-3 shadow-elegant"
          style={{ top: bubbleTop, left: bubbleLeft }}
        >
          <div className="flex items-start gap-2">
            <p dir="rtl" lang="ar" className="min-w-0 flex-1 font-arabic text-base leading-relaxed text-foreground">
              {reveal.arabic}
            </p>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setReveal(null)}
              className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        aria-label="Show Arabic"
        aria-pressed={picking}
        onClick={() => (picking ? finish() : setPicking(true))}
        className={cn(
          "fixed left-3 z-40 flex h-11 min-w-11 items-center justify-center rounded-full px-3 shadow-lg transition-transform hover:scale-105 md:left-6",
          // English chrome runs left to right, so the desktop rail is on this side.
          !ownsItsBottom && "lg:left-28",
          ownsItsBottom ? "bottom-36 md:bottom-24" : "bottom-24 md:bottom-6",
          picking ? "bg-foreground text-background" : "bg-card text-foreground ring-1 ring-border",
        )}
      >
        <span lang="ar" className="font-arabic text-lg font-bold leading-none">
          ع
        </span>
      </button>
    </div>
  );
}
