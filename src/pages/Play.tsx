import { lazy, Suspense, useMemo } from "react";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { PageCorner } from "@/components/shell/PageCorner";
import { RouteTabs, type RouteTab } from "@/components/play/RouteTabs";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { lazyRetry } from "@/lib/lazyRetry";

const VocabGames = lazy(lazyRetry(() => import("./VocabGames")));
const VocabBattles = lazy(lazyRetry(() => import("./VocabBattles")));
const DailyChallenge = lazy(lazyRetry(() => import("./DailyChallenge")));

export type PlayTab = "solo" | "battles" | "daily";

/** Each tab is the address the tool always had; /play itself is the games tab. */
const TABS: readonly RouteTab<PlayTab>[] = [
  { id: "solo", label: "ألعاب الكلمات", to: "/vocab-games" },
  { id: "battles", label: "المعارك", to: "/battles" },
  { id: "daily", label: "تحدي اليوم", to: "/daily-challenge" },
];

/**
 * Play: the word games, battles against friends, and the daily challenge,
 * behind one tab row.
 *
 * `/play`, `/vocab-games`, `/battles` and `/daily-challenge` all render this
 * page; the route chooses which tab is on and keeps its own sign-in gate. The
 * three bodies are the pages they used to be, minus their own shell, so their
 * queries, scoring and edge-function calls are untouched. `/battles/:battleId`
 * is a different page and stays one.
 */
const Play = ({ tab = "solo" }: { tab?: PlayTab }) => {
  // What the assistant is told on this page. No tab body publishes a context of
  // its own today; one that starts to should be checked against this, since
  // which registration wins depends on effect order, not on intent.
  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Play",
        summary:
          "The play page: English word games on the learner's own words, battles against friends, and the daily challenge.",
      }),
      [],
    ),
  );

  return (
    <AppShell>
      {/* The leaderboard sits with the title rather than in the tab row, so
          the three tabs keep the full width of a phone. */}
      <div className="mb-3 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">العب</h1>
        <div className="flex items-center gap-3">
          <Link
            to="/leaderboard"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline hover:text-foreground"
          >
            <Trophy className="h-4 w-4" /> لوحة الصدارة
          </Link>
          <PageCorner />
        </div>
      </div>
      <RouteTabs label="العب" tabs={TABS} active={tab} />
      <Suspense fallback={<LoadingPanel variant="page" />}>
        {tab === "solo" && <VocabGames />}
        {tab === "battles" && <VocabBattles />}
        {tab === "daily" && <DailyChallenge />}
      </Suspense>
    </AppShell>
  );
};

export default Play;
