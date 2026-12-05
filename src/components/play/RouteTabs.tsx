import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface RouteTab<Id extends string = string> {
  id: Id;
  /** Chrome, so simple MSA. */
  label: string;
  /** The address the tab lives at. Tabs are links, not state, so the old
   *  addresses stay first-class: each one is just this page with its tab on. */
  to: string;
}

interface RouteTabsProps<Id extends string> {
  /** Names the landmark for assistive tech ("العب", "تقدّمك"). */
  label: string;
  tabs: readonly RouteTab<Id>[];
  /** The tab that is on, or null when none is (the Ask page before a question). */
  active: Id | null;
  /** Something small at the end of the row, such as a link to the leaderboard. */
  aside?: ReactNode;
}

/**
 * The tab row Ask, Play and Progress share.
 *
 * Each tab is a link to the route that renders that tab, rather than a piece
 * of component state. That keeps `/vocab-games`, `/battles`, `/profile` and the
 * rest working as the addresses they always were (a bookmark, a push
 * notification or a spec that navigates by URL lands on the right tab), each
 * route keeps its own sign-in gate, and the back button moves between tabs
 * the way a learner expects.
 */
export function RouteTabs<Id extends string>({ label, tabs, active, aside }: RouteTabsProps<Id>) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      {/* Scrolls sideways when a narrow phone cannot fit every label, without
          drawing a scrollbar under the row. */}
      <nav
        aria-label={label}
        className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-2xl bg-muted p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            to={tab.to}
            aria-current={tab.id === active ? "page" : undefined}
            className={cn(
              "inline-flex flex-1 items-center justify-center whitespace-nowrap rounded-xl px-2.5 py-1.5 coarse:min-h-11 text-center text-sm font-medium no-underline transition-colors",
              tab.id === active
                ? "bg-card text-foreground shadow-soft"
                : "text-muted-foreground hover:text-foreground active:bg-card/60",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {aside}
    </div>
  );
}
