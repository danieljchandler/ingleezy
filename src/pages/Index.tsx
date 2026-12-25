import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Flame, GraduationCap } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useTodayQueue, type TodayTaskId } from "@/hooks/useTodayQueue";
import { useTodaysVideo } from "@/hooks/useTodaysVideo";
import { useHomeLayout } from "@/hooks/useHomeLayout";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useInterfaceLanguage } from "@/hooks/useInterfaceLanguage";
import { useReviewStreak } from "@/hooks/useReviewStreak";
import { useUserVocabularyDueCount } from "@/hooks/useUserVocabulary";
import { useDialect } from "@/contexts/DialectContext";
import { HomeSectionId, isSectionVisible } from "@/lib/homeLayout";
import { isEnglishChrome } from "@/lib/interfaceLanguage";
import { PAGE_HINTS } from "@/lib/pageHints";
import { AR } from "@/lib/strings";
import { buildPlan, dueCount } from "@/lib/todayPlan";
import { Button } from "@/components/design-system";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { WordRow } from "@/components/caption";
import { NotificationBell } from "@/components/NotificationBell";
import { DueBand } from "@/components/today/DueBand";
import { TodayHero } from "@/components/today/TodayHero";
import { TodayQueue } from "@/components/today/TodayQueue";
import { TodayWeek } from "@/components/today/TodayWeek";
import { IngleezyMark } from "@/components/brand/IngleezyMark";
import { PhraseOfTheDay } from "@/components/PhraseOfTheDay";
import { ContinueCard } from "@/components/ContinueCard";
import { LandingHero } from "@/components/LandingHero";
import { Footer } from "@/components/Footer";

/**
 * Today: the daily plan at /today.
 *
 * One question to answer — what should I do now? — so the page opens on one
 * next step, as big as it can be. Under it comes the review that is due,
 * because it decays if skipped, then a short list for a learner with time
 * left, then the week. The order of the ordered sections is the learner's own
 * (Settings); the next step always leads.
 *
 * From `lg` the next step stands on its own side and the day's list on the
 * other. On a phone it is all one column.
 */

/** Weekday, day and month, with Western digits and the Gregorian calendar. */
const DATE_PARTS = { weekday: "long", day: "numeric", month: "long" } as const;
const DATE_ARABIC = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", DATE_PARTS);
const DATE_ENGLISH = new Intl.DateTimeFormat("en-GB", DATE_PARTS);

/** The profile columns Today reads. Cast from `unknown`: the generated types predate the per-dialect placement columns. */
interface TodayProfile {
  display_name: string | null;
  onboarding_completed: boolean | null;
  placement_level: string | null;
  placement_level_gulf: string | null;
  placement_level_egyptian: string | null;
  placement_level_yemeni: string | null;
}

function greetingFor(hour: number): string {
  return hour < 12 ? AR.today.greetingMorning : AR.today.greetingEvening;
}

const Index = () => {
  const navigate = useNavigate();
  const { activeDialect } = useDialect();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { isAdmin } = useAdminAuth();
  const { state: homeLayout } = useHomeLayout();
  const tasks = useTodayQueue();
  const { video, isLoading: videoLoading } = useTodaysVideo();
  const { language } = useInterfaceLanguage();
  const { days: streak } = useReviewStreak();
  const { data: words } = useUserVocabularyDueCount();

  // Dialect-aware placement level decides whether the placement prompt is still
  // worth showing; the display name is the greeting's.
  const [placementLevel, setPlacementLevel] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);

  // Check onboarding + placement status for authenticated users (per active dialect).
  useEffect(() => {
    if (!isAuthenticated || authLoading || !user) return;
    const checkProfile = async () => {
      const { data: row } = await supabase
        .from("profiles")
        .select("display_name, onboarding_completed, placement_level, placement_level_gulf, placement_level_egyptian, placement_level_yemeni")
        .eq("user_id", user.id)
        .maybeSingle();
      const data = row as unknown as TodayProfile | null;
      if (data && !data.onboarding_completed) {
        navigate("/onboarding");
      }
      if (data) {
        const key = `placement_level_${activeDialect.toLowerCase()}` as keyof TodayProfile;
        const perDialect = data[key] as string | null | undefined;
        const fallback = activeDialect === "Gulf" ? data.placement_level : null;
        setPlacementLevel(perDialect || fallback || null);
        setDisplayName(data.display_name ?? null);
      }
    };
    checkProfile();
  }, [isAuthenticated, authLoading, user, navigate, activeDialect]);

  if (authLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <IngleezyMark animate className="h-10 text-primary" label="جارٍ التحميل" />
      </div>
    );
  }

  // Logged-out visitors get the landing hero instead of the plan.
  if (!isAuthenticated) {
    return (
      <AppShell>
        <LandingHero />
        <Footer />
      </AppShell>
    );
  }

  const firstName = displayName?.split(" ")[0] || user?.email?.split("@")[0] || "";
  const greeting = greetingFor(new Date().getHours());

  const plan = buildPlan(tasks);
  const review = tasks.find((task) => task.id === "flashcards");
  // The band is for reviews that are not already the next step.
  const showDue = plan.next?.id !== "flashcards";
  const shown: TodayTaskId[] = [
    ...(plan.next ? [plan.next.id] : []),
    ...(showDue && dueCount(review) > 0 ? (["flashcards"] as const) : []),
  ];

  const sections: Partial<Record<HomeSectionId, React.ReactNode>> = {
    "placement-banner": !placementLevel ? (
      <div className="border-t border-border">
        <WordRow
          to="/placement"
          title={AR.home.placementTitle}
          subtitle={AR.home.placementBody}
          word="Level"
        />
      </div>
    ) : null,

    "daily-queue": (
      <div className="space-y-6">
        {showDue && <DueBand review={review} />}
        <TodayQueue plan={plan} shown={shown} />
        <TodayWeek />
      </div>
    ),

    "phrase-of-the-day": <PhraseOfTheDay />,
  };

  return (
    <AppShell wide>
      <PageHeader
        title={firstName ? `${greeting}، ${firstName}` : greeting}
        word="Today"
        // The drawn word's Arabic twin in English mode; the title is a greeting.
        wordArabic={AR.home.today}
        section={(isEnglishChrome(language) ? DATE_ENGLISH : DATE_ARABIC).format(new Date())}
        meta={
          streak > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <Flame className="h-3.5 w-3.5 text-accent-ink" aria-hidden />
              <span>{AR.streak.days(streak)}</span>
            </span>
          )
        }
        hint={PAGE_HINTS.today}
        action={
          <>
            {isAdmin && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate("/admin")}
                className="text-muted-foreground hover:text-foreground"
                title={AR.common.admin}
                aria-label={AR.common.admin}
              >
                <GraduationCap className="h-4 w-4" />
              </Button>
            )}
            <NotificationBell />
          </>
        }
      />

      <div className="lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10">
        <TodayHero next={plan.next} video={video} isLoading={videoLoading} />

        <div className="mt-4 min-w-0 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
          {homeLayout.order.map((id) => {
            if (!isSectionVisible(id, homeLayout)) return null;
            const node = sections[id];
            return node ? <div key={id}>{node}</div> : null;
          })}
        </div>

        <aside className="mt-6 space-y-6 lg:col-start-1">
          <ContinueCard />

          {/* The tutor, one tap away. The Speak page has the rest. */}
          <section aria-labelledby="today-talk">
            <div className="flex items-center justify-between gap-3">
              <h2 id="today-talk" className="font-sans text-lg font-semibold leading-7">{AR.today.talkTitle}</h2>
              <Link to="/skills/speak" className="inline-flex min-h-11 items-center text-sm font-semibold text-foreground underline underline-offset-4">
                {AR.today.talkAll}
              </Link>
            </div>
            <WordRow to="/conversation" title={AR.today.talkCall} subtitle={AR.today.talkCallBody} word="Call" />
            <WordRow to="/how-do-i-say" title={AR.today.talkAsk} word="Say it" />
            <WordRow
              to="/my-words"
              title={AR.today.wordsLabel}
              subtitle={words ? AR.today.savedWords(words.totalCount) : undefined}
              word="My words"
            />
          </section>
        </aside>
      </div>
    </AppShell>
  );
};

export default Index;
