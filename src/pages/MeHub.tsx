import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatBand, WordRow } from "@/components/caption";
import { ToolSearch } from "@/components/me/ToolSearch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useUserXP } from "@/hooks/useGamification";
import { useSRSStats } from "@/hooks/useSRSStats";
import { useReviewStreak } from "@/hooks/useReviewStreak";
import { AR } from "@/lib/strings";

/**
 * أنا: where you are, then your things, then a way to find anything.
 *
 * The figures come first because they are the reason to open your own page.
 * The rows below are only what has no better home: what trains a skill is on
 * that skill's page, and everything else is one search away at the foot.
 *
 * D3: `/transcribe`, `/my-transcriptions` and `/native-feedback` stay hidden
 * until there are English versions of them.
 */

interface Item {
  label: string;
  /** Its name in English, drawn where an icon would sit. */
  word: string;
  to: string;
  show?: boolean;
}

const groups = (signedIn: boolean, admin: boolean): { title: string; items: Item[] }[] => [
  {
    title: "تقدّمك والناس",
    items: [
      { label: "تقدّمك", word: "Progress", to: "/progress", show: signedIn },
      { label: "أخطاؤك", word: "Mistakes", to: "/mistakes", show: signedIn },
      { label: "الأصدقاء", word: "Friends", to: "/friends", show: signedIn },
      { label: "لوحة الصدارة", word: "Ranking", to: "/leaderboard" },
    ],
  },
  {
    title: "مكتبتك",
    items: [
      { label: "كلماتي", word: "My words", to: "/my-words", show: signedIn },
      { label: "ترجمات محفوظة", word: "Saved", to: "/translate/saved", show: signedIn },
      { label: "فيديوهات أعجبتني", word: "Liked", to: "/liked-videos", show: signedIn },
      { label: "المحادثات السابقة", word: "Chats", to: "/saved-chats", show: signedIn },
    ],
  },
  {
    title: "اسأل والعب",
    items: [
      { label: "اسأل", word: "Ask", to: "/ask" },
      { label: "العب", word: "Play", to: "/play" },
      { label: "أضِف مقطعك", word: "Add", to: "/add", show: signedIn },
    ],
  },
  {
    title: "حسابك",
    items: [
      { label: "الإعدادات", word: "Settings", to: "/settings", show: signedIn },
      { label: "الأسعار والباقات", word: "Plans", to: "/pricing" },
      { label: "الإدارة", word: "Admin", to: "/admin", show: admin },
    ],
  },
];

const MeHub = () => {
  const { user, isAuthenticated } = useAuth();
  const { isAdmin } = useAdminAuth();
  const xp = useUserXP();
  const srs = useSRSStats();
  const streak = useReviewStreak();

  const { data: displayName } = useQuery({
    queryKey: ["me-display-name", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data?.display_name as string | null | undefined) ?? null;
    },
    enabled: !!user,
  });

  const name = displayName?.trim() || user?.email?.split("@")[0] || "";
  // A figure that could not be read is a dash. A 0 would say "nothing is due".
  const figure = (query: { isError: boolean; isLoading: boolean }, value: number) =>
    query.isError ? "—" : query.isLoading ? "…" : value;
  const failed = [xp, srs, streak].filter((query) => query.isError);

  return (
    <AppShell wide>
      <PageHeader
        section="أنا"
        word="Me"
        wordArabic="أنا"
        title={<span data-no-translate={name ? "" : undefined} dir="auto">{name || "أنا"}</span>}
      />

      <StatBand
        stats={[
          { value: figure(xp, xp.data?.level ?? 1), label: "المستوى", to: "/progress" },
          { value: figure(streak, streak.days), label: AR.today.streakUnit(streak.days) },
          { value: figure(srs, srs.data?.totalCards ?? 0), label: "بطاقاتك" },
          { value: figure(srs, srs.data?.totalDueNow ?? 0), label: "مستحقة الآن", to: "/review" },
        ]}
      />
      {failed.length > 0 && (
        <p role="alert" className="mt-2 flex flex-wrap items-center gap-x-2 text-sm leading-6 text-muted-foreground">
          <span>تعذّر تحميل بعض أرقامك.</span>
          <button
            type="button"
            className="min-h-11 font-semibold text-foreground underline underline-offset-4"
            onClick={() => failed.forEach((query) => void query.refetch())}
          >
            حاول مرة أخرى
          </button>
        </p>
      )}

      <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-2">
        {groups(isAuthenticated, isAdmin).map(({ title, items }) => (
          <section key={title}>
            <h2 className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">{title}</h2>
            {items.filter((item) => item.show !== false).map(({ label, word, to }) => (
              <WordRow key={to} title={label} word={word} to={to} />
            ))}
          </section>
        ))}
      </div>

      <div className="mt-8">
        <ToolSearch signedIn={isAuthenticated} admin={isAdmin} />
      </div>
    </AppShell>
  );
};

export default MeHub;
