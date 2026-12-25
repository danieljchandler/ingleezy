import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AppDock, useDockVisible } from "@/components/shell/AppDock";
import { FeedbackWidget } from "@/components/feedback/FeedbackWidget";
import { AskAiFab } from "@/components/assistant/AskAiFab";
import { useAskAiFabVisible } from "@/hooks/useAskAiFab";
import { useAiAssistant } from "@/contexts/AiAssistantContext";

interface AppShellProps {
  children: ReactNode;
  className?: string;
  /** Use compact padding for learning/review screens */
  compact?: boolean;
  /**
   * More than a reading column from `lg` up: `true` for a grid of cards,
   * "full" for side-by-side layouts such as a video beside its transcript.
   */
  wide?: boolean | "full";
}

/**
 * AppShell - Consistent layout wrapper for all pages
 *
 * Provides unified spacing on the plain brand ground.
 * Use compact mode for immersive learning screens.
 */
export function AppShell({ children, className, compact = false, wide = false }: AppShellProps) {
  const showNav = useDockVisible();
  const fabVisible = useAskAiFabVisible();
  // The Ask AI panel is non-modal, so the page has to make room for it rather
  // than sit underneath it.
  const { isOpen: aiOpen } = useAiAssistant();

  return (
    <div
      className={cn(
        "min-h-[100dvh] relative bg-background",
        "transition-[padding] duration-300 ease-lahja motion-reduce:transition-none",
        // Only from lg: below that there isn't room to inset without squeezing
        // the text column, so the rail simply overlaps (still readable — no scrim).
        aiOpen && "lg:pe-[28rem]",
        // The dock stands up into a rail along the inline start from lg.
        showNav && "lg:ps-24",
        className,
      )}
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {/* The page wash: a gold glow from one top corner, turquoise from the
          other, fading out before the content gets busy. Lighting, not
          ornament (the Sadu watermark that once sat here was heritage
          decoration doing no job), so nothing that must be read depends on
          it. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[320px] bg-wash-page" />
      <div className={cn(
        // `backwards`, not `both`: a retained final keyframe leaves a transform
        // on this column, which would anchor every position:fixed descendant
        // to it instead of to the window.
        "relative mx-auto w-full max-w-2xl animate-fade-up [animation-fill-mode:backwards]",
        wide && (wide === "full" ? "lg:max-w-[88rem] lg:px-10" : "lg:max-w-5xl"),
        compact ? "px-4 py-5 sm:px-5 sm:py-6" : "px-4 pt-4 pb-8 sm:px-6 md:pt-6 md:pb-12",
        // Clearance for the dock and its raised middle at every width below
        // lg, where it is a bottom bar. The md: padding above is a separate
        // group for tailwind-merge, so the clearance is restated there. From
        // lg the dock is a rail and the page only clears the corner buttons.
        showNav && "pb-36 md:pb-36 lg:pb-24",
        !showNav && fabVisible && "pb-28 md:pb-28",
        // Let the page scroll clear of the bottom sheet, or its lower half is
        // unreachable while the panel is open.
        aiOpen && "max-sm:pb-[60dvh]",
      )}>
        {children}
      </div>
      <AppDock />
      <FeedbackWidget />
      <AskAiFab />
    </div>
  );
}

