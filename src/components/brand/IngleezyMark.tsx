import { cn } from "@/lib/utils";
import { ALEF_MARK as M } from "./alefMark";

/**
 * The Ingleezy mark: the wordmark's إ, an alef bar with the hamza below,
 * drawn inline so the bar inherits `currentColor` and can carry the signature
 * loading pulse — the bar breathes, the hamza ticks up to meet it. A glyph
 * from the name doing the waiting instead of a generic spinner.
 *
 * The hamza is always the accent red, whatever colour the bar takes: the
 * highlighter is the one loud colour in the identity.
 */
export function IngleezyMark({
  className,
  animate = false,
  label,
}: {
  className?: string;
  /** Turn on the loading pulse. Off, it is a static logo glyph. */
  animate?: boolean;
  /** Accessible name; omit for purely decorative uses. */
  label?: string;
}) {
  // Crop to the ink: stem top to hamza bottom, with room for the stroke.
  const pad = 40;
  const top = -1490 - pad;
  return (
    <svg
      viewBox={`0 ${top} ${M.advance} ${M.hamzaBottom - top + pad}`}
      className={cn("h-8 w-auto overflow-visible", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={M.alef} fill="currentColor" className={animate ? "animate-mark-bar" : undefined} />
      <path
        d={M.hamza}
        fill="hsl(var(--accent))"
        stroke="hsl(var(--accent))"
        strokeWidth={M.hamzaStroke}
        strokeLinejoin="round"
        className={animate ? "animate-mark-dot" : undefined}
      />
    </svg>
  );
}

/**
 * Full-height centered loading state built on the mark. Drop-in replacement
 * for a page-level spinner.
 */
export function IngleezyLoading({ className }: { className?: string }) {
  return (
    <div className={cn("flex min-h-[40vh] items-center justify-center", className)}>
      <IngleezyMark animate className="h-12 text-foreground" label="جارٍ التحميل" />
    </div>
  );
}
