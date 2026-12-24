import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { StatBand } from "@/components/caption";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { Figures, ProgressSection } from "@/components/progress/ProgressSection";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { LevelJourneyCard } from "@/components/social/LevelJourneyCard";
import { ReferralCard } from "@/components/social/ReferralCard";
import { GoalBar } from "@/components/today/DailyGoal";
import { TodayWeek } from "@/components/today/TodayWeek";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/useAuth";
import { calculateLevel, useUserAchievements, useUserXP, xpProgressInLevel } from "@/hooks/useGamification";
import { supabase } from "@/integrations/supabase/client";
import { achievementGoal, achievementName } from "@/lib/achievementText";
import { dayMonthText, monthYearText } from "@/lib/dayText";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { effectiveStreak, STREAK_COLUMNS } from "@/lib/streak";

interface DialectStudy {
  dialect: string;
  wordCount: number;
  matureCount: number;
}

/** A word whose next review is a week or more away has settled. */
const SETTLED_DAYS = 7;
const BADGES_SHOWN = 6;

const DIALECT_NAMES: Record<string, string> = { Gulf: "خليجي", Egyptian: "مصري", Yemeni: "يمني" };

async function loadProfile(userId: string) {
  const [profileRes, vocab, streakRes] = await Promise.all([
    supabase.from("profiles").select("display_name, avatar_url, created_at").eq("user_id", userId).maybeSingle(),
    fetchAllRows<{ dialect: string | null; interval_days: number | null }>((from, to) =>
      supabase.from("user_vocabulary").select("dialect, interval_days").eq("user_id", userId).order("id").range(from, to),
    ),
    supabase.from("review_streaks").select(STREAK_COLUMNS).eq("user_id", userId).maybeSingle(),
  ]);
  if (profileRes.error) throw profileRes.error;
  if (streakRes.error) throw streakRes.error;

  const byDialect = new Map<string, DialectStudy>();
  for (const { dialect, interval_days } of vocab) {
    // Words saved before the column existed carry no dialect.
    const name = dialect ?? "Gulf";
    const entry = byDialect.get(name) ?? { dialect: name, wordCount: 0, matureCount: 0 };
    entry.wordCount += 1;
    if ((interval_days ?? 0) >= SETTLED_DAYS) entry.matureCount += 1;
    byDialect.set(name, entry);
  }
  return {
    profile: profileRes.data,
    dialects: [...byDialect.values()].sort((a, b) => b.wordCount - a.wordCount),
    streak: effectiveStreak(streakRes.data),
    longest: streakRes.data?.longest_streak ?? 0,
  };
}

/** The first tab of Progress: who you are here, and how far you have come. */
const Profile = () => {
  const { user } = useAuth();
  const xp = useUserXP();
  const badges = useUserAchievements();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["profile", user?.id, "passport"],
    queryFn: () => loadProfile(user!.id),
    enabled: !!user,
  });

  if (isPending) return <LoadingPanel variant="page" />;
  if (!data) return <QueryErrorState error={error} onRetry={() => void refetch()} title="تعذّر تحميل بيانات الملف الشخصي" />;

  const { profile, dialects, streak, longest } = data;
  const totalXp = xp.data?.total_xp;
  const level = totalXp === undefined ? null : calculateLevel(totalXp);
  const progress = xpProgressInLevel(totalXp ?? 0);
  const words = dialects.reduce((sum, d) => sum + d.wordCount, 0);
  const settled = dialects.reduce((sum, d) => sum + d.matureCount, 0);
  const name = profile?.display_name?.trim();
  const initial = (name?.[0] ?? user?.email?.[0] ?? "?").toUpperCase();
  const earned = badges.data ?? [];

  return (
    <div className="pb-10">
      <div className="mb-5 flex items-center gap-4">
        <Avatar className="h-16 w-16">
          <AvatarImage src={profile?.avatar_url ?? undefined} alt="" />
          <AvatarFallback className="font-heading text-2xl" data-no-translate>{initial}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading text-2xl font-semibold leading-9" data-no-translate={name ? true : undefined}>
            {name ? <bdi>{name}</bdi> : "مسافر"}
          </h2>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {`عضو منذ ${profile?.created_at ? monthYearText(profile.created_at) : "—"}`}
          </p>
        </div>
        <Link to="/settings" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 hover:text-accent-ink">
          الإعدادات
        </Link>
      </div>

      <StatBand
        stats={[
          { value: level ?? "—", label: "المستوى" },
          { value: streak, label: "السلسلة" },
          { value: words, label: "الكلمات", to: "/my-words" },
          { value: badges.data ? earned.length : "—", label: "الأوسمة" },
        ]}
      />

      {level !== null && (
        <div className="mt-5">
          <p className="text-sm leading-6">{`بقي ${progress.needed - progress.current} نقطة إلى المستوى ${level + 1}`}</p>
          <GoalBar value={progress.current} target={progress.needed} className="mt-1.5 h-1.5 [&>span]:bg-foreground" />
        </div>
      )}

      <div className="mt-8 grid items-start gap-x-12 gap-y-10 lg:grid-cols-2">
        <div className="space-y-5">
          <TodayWeek />
          <Figures
            items={[
              { value: longest, label: "أطول سلسلة بالأيام" },
              { value: settled, label: "كلمات ثابتة" },
              { value: totalXp === undefined ? "—" : totalXp.toLocaleString("en-US"), label: "كل النقاط" },
            ]}
          />
        </div>

        <LevelJourneyCard />

        <ProgressSection title="كلماتك حسب اللهجة" note="الكلمة الثابتة هي التي لا تحتاج مراجعتها إلا بعد أسبوع أو أكثر.">
          {dialects.length === 0 ? (
            <p className="py-3 text-sm leading-6 text-muted-foreground">
              لا كلمات بعد.{" "}
              <Link to="/discover" className="font-semibold text-foreground underline underline-offset-4">شاهد مقطعاً واحفظ أول كلمة</Link>
            </p>
          ) : (
            <ul>
              {dialects.map(({ dialect, wordCount, matureCount }) => (
                <li key={dialect} className="border-b border-border py-3 last:border-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold leading-7">{DIALECT_NAMES[dialect] ?? dialect}</span>
                    <span className="text-sm tabular-nums text-muted-foreground">{`${matureCount} ثابتة من ${wordCount}`}</span>
                  </div>
                  <GoalBar value={matureCount} target={wordCount} className="mt-1.5 [&>span]:bg-foreground" />
                </li>
              ))}
            </ul>
          )}
        </ProgressSection>

        <ProgressSection
          title="أحدث الأوسمة"
          action={
            earned.length > BADGES_SHOWN ? (
              <span className="text-[13px] leading-6 text-muted-foreground">{`${BADGES_SHOWN} من ${earned.length}`}</span>
            ) : undefined
          }
        >
          {badges.isError && !badges.data ? (
            <QueryErrorState size="inline" error={badges.error} onRetry={() => void badges.refetch()} title="تعذّر تحميل أوسمتك" />
          ) : earned.length === 0 && !badges.isPending ? (
            <p className="py-3 text-sm leading-6 text-muted-foreground">
              لا أوسمة بعد.{" "}
              <Link to="/review" className="font-semibold text-foreground underline underline-offset-4">راجع كلماتك واكسب أول وسام</Link>
            </p>
          ) : (
            <BadgeList badges={earned} />
          )}
        </ProgressSection>

        <div className="lg:col-span-2">
          <ReferralCard />
        </div>
      </div>
    </div>
  );
};

type Badges = NonNullable<ReturnType<typeof useUserAchievements>["data"]>;

function BadgeRow({ badge }: { badge: Badges[number] }) {
  const goal = achievementGoal(badge.achievement);
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-border py-2 last:border-0">
      <span aria-hidden className="w-8 shrink-0 text-center text-2xl leading-none">{badge.achievement?.icon ?? ""}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-6" data-no-translate>{achievementName(badge.achievement)}</span>
        {goal && <span className="block text-[13px] leading-5 text-muted-foreground">{goal}</span>}
      </span>
      {badge.earned_at && <span className="shrink-0 text-[13px] text-muted-foreground">{dayMonthText(badge.earned_at)}</span>}
    </li>
  );
}

/** The newest six; the rest open in place, since no other page lists them. */
function BadgeList({ badges }: { badges: Badges }) {
  const rest = badges.slice(BADGES_SHOWN);
  return (
    <>
      <ul aria-label="أوسمتك">{badges.slice(0, BADGES_SHOWN).map((badge) => <BadgeRow key={badge.id} badge={badge} />)}</ul>
      {rest.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4">عرض الكل</summary>
          <ul>{rest.map((badge) => <BadgeRow key={badge.id} badge={badge} />)}</ul>
        </details>
      )}
    </>
  );
}

export default Profile;
