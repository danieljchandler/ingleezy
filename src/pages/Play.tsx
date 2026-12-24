import { lazy, Suspense, useMemo } from "react";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { PageCorner } from "@/components/shell/PageCorner";
import { RouteTabs, type RouteTab } from "@/components/play/RouteTabs";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { lazyRetry } from "@/lib/lazyRetry";
import { playingFlag } from "@/lib/mountFlag";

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

  // A round takes the whole page: its own way out is the only control it needs.
  const playing = playingFlag.useIsRaised();

  return (
    <AppShell wide>
      {!playing && (
        <>
          <div className="mb-3 empty:hidden"><PageCorner /></div>
          <PageHeader
            section="كلمات"
            title="العب"
            word="Play"
            className="mb-4"
            action={
              <Link
                to="/leaderboard"
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground no-underline transition-colors hover:text-foreground"
              >
                <Trophy className="h-4 w-4" aria-hidden /> لوحة الصدارة
              </Link>
            }
          />
          <RouteTabs label="العب" tabs={TABS} active={tab} />
        </>
      )}
      <Suspense fallback={<RowsLoading />}>
        {tab === "solo" && <VocabGames />}
        {tab === "battles" && <VocabBattles />}
        {tab === "daily" && <DailyChallenge />}
      </Suspense>
    </AppShell>
  );
};

export default Play;
