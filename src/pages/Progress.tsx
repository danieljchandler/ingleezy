import { lazy, Suspense, useMemo } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { RouteTabs, type RouteTab } from "@/components/play/RouteTabs";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { lazyRetry } from "@/lib/lazyRetry";
import { PAGE_HINTS } from "@/lib/pageHints";

const Profile = lazy(lazyRetry(() => import("./Profile")));
const LearningAnalytics = lazy(lazyRetry(() => import("./LearningAnalytics")));
const Mistakes = lazy(lazyRetry(() => import("./Mistakes")));

export type ProgressTab = "you" | "charts" | "weak";

/** Each tab is the address the page always had; /progress itself is the first tab. */
const TABS: readonly RouteTab<ProgressTab>[] = [
  { id: "you", label: "مستواك", to: "/profile" },
  { id: "charts", label: "الإحصاءات", to: "/analytics" },
  { id: "weak", label: "أخطاؤك", to: "/mistakes" },
];

/**
 * Progress: the passport (level, streak, badges), the charts, and the mistakes
 * the learner keeps making, behind one tab row.
 *
 * `/progress`, `/profile`, `/analytics` and `/mistakes` all render this page;
 * the route chooses which tab is on. Editing the name and picture stays in
 * Settings, which the passport links to.
 */
const Progress = ({ tab = "you" }: { tab?: ProgressTab }) => {
  // What the assistant is told on this page. No tab body publishes a context of
  // its own today (see Play.tsx).
  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Progress",
        summary:
          "The progress page: the learner's level, streak and badges; their study charts; and the English mistakes they keep making.",
      }),
      [],
    ),
  );

  return (
    <AppShell wide>
      <PageHeader
        title="تقدّمك"
        word="Progress"
        section={
          <Link to="/me" className="-my-3 inline-flex min-h-11 min-w-11 items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
            <ChevronBack className="h-3.5 w-3.5" aria-hidden />
            أنا
          </Link>
        }
        hint={tab === "charts" ? PAGE_HINTS["learning-analytics"] : undefined}
        className="mb-4"
      />
      <RouteTabs label="تقدّمك" tabs={TABS} active={tab} />
      <Suspense fallback={<LoadingPanel variant="page" />}>
        {tab === "you" && <Profile />}
        {tab === "charts" && <LearningAnalytics />}
        {tab === "weak" && <Mistakes />}
      </Suspense>
    </AppShell>
  );
};

export default Progress;
