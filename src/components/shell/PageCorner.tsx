import * as React from "react";
import { Home } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDockVisible } from "@/components/shell/AppDock";
import { cn } from "@/lib/utils";

/**
 * The home button in a page's top corner, on the pages that have no dock.
 *
 * Where the dock is showing it already has Home and Me, so this draws nothing.
 * Where the dock is hidden (playback, review, quizzes, auth, admin, and every
 * page for a visitor who is not signed in) it is the way out, and taking it
 * away would strand someone mid-lesson.
 *
 * Some Radix/shadcn components pass refs to their children via `asChild`, so
 * this forwards refs.
 */
export const PageCorner = React.forwardRef<HTMLButtonElement, { className?: string }>(
  ({ className }, ref) => {
    const navigate = useNavigate();
    const dockVisible = useDockVisible();

    if (dockVisible) return null;

    return (
      <button
        ref={ref}
        onClick={() => navigate("/")}
        className={cn(
          "w-11 h-11 rounded-xl",
          "flex items-center justify-center",
          "bg-card/80 border border-border",
          "transition-all duration-200",
          "hover:bg-card hover:border-primary/20 active:scale-95",
          "focus:outline-none focus:ring-2 focus:ring-primary/30",
          className,
        )}
        aria-label="الرئيسية"
        type="button"
      >
        <Home className="w-5 h-5 text-muted-foreground" />
      </button>
    );
  },
);
PageCorner.displayName = "PageCorner";
