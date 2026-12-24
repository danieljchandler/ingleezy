import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bookmark, MessageCircleQuestion, Captions, Plus, RotateCcw, Play, Zap } from "lucide-react";
import { AppDock } from "@/components/shell/AppDock";
import { useDiscoverFeed } from "@/hooks/useDiscoverFeed";
import { useSwipeSurfaces } from "@/hooks/useSwipeSurfaces";
import { useAuth } from "@/hooks/useAuth";
import { useReviewStreak } from "@/hooks/useReviewStreak";
import { supabase } from "@/integrations/supabase/client";
import { IngleezyMark } from "@/components/brand/IngleezyMark";
import { AppShell } from "@/components/layout/AppShell";
import { LandingHero } from "@/components/LandingHero";
import { Footer } from "@/components/Footer";
import { cn } from "@/lib/utils";

/**
 * The home screen: real English, one clip at a time.
 *
 * The app used to open on Today — a greeting, a streak, and a daily plan.
 * That dashboard kept its content and moved to /today when the feed took the
 * front door (with the landing hero shown to signed-out visitors). It is a
 * full-screen, dark player, because that is what video is in every app this
 * audience uses.
 *
 * Vertical scroll moves through clips. A horizontal swipe toward the end/left
 * edge (leftward, forward in an RTL app — see useSwipeSurfaces) opens the
 * library (/library).
 *
 * The action rail is where the old hub lists went. "Transcribe" and "Ask" were
 * destinations you navigated to and then had to feed with content; here they
 * are buttons on the clip in front of you, which is what they always were.
 */

const Feed = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [seed] = useState(() => Math.floor(Math.random() * 100000));
  const { data: feed, isPending } = useDiscoverFeed(seed);
  const swipe = useSwipeSurfaces({ onNext: () => navigate("/library") });
  const { days: streakDays } = useReviewStreak();

  // OAuth sign-in redirects to /, so check onboarding_completed here too
  // (just like /today) so a new learner does not skip the wizard.
  useEffect(() => {
    if (!isAuthenticated || authLoading || !user) return;
    let cancelled = false;
    supabase
      .from("profiles")
      .select("onboarding_completed")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data && !data.onboarding_completed) navigate("/onboarding");
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, authLoading, user, navigate]);

  const items = useMemo(() => feed?.items ?? [], [feed]);

  if (authLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <IngleezyMark animate className="h-10 text-primary" label="جارٍ التحميل" />
      </div>
    );
  }

  // A visitor who has never signed in has no feed to show — the recommender
  // is keyed on their history — so the front door stays the landing page for
  // them. Dropping a stranger into an empty video feed would be the worst
  // possible first impression of an app whose whole pitch is the content.
  if (!isAuthenticated) {
    return (
      <AppShell>
        <LandingHero />
        <Footer />
      </AppShell>
    );
  }

  return (
    <div
      {...swipe}
      className="dark relative min-h-[100dvh] bg-black text-white lg:ps-24"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      {/* Chrome floats over the media rather than pushing it down — the clip
          is the page, so nothing above it should claim vertical space. */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-3 pt-3 lg:start-24"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
        <div className="pointer-events-auto">
          {/* Add lives here since Ask took the middle of the dock: the feed is
              where a learner thinks of the clip they wish were in it. */}
          <Link
            to="/add"
            aria-label="أضِف مقطعك"
            className="grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition-transform active:scale-95"
          >
            <Plus className="h-6 w-6" strokeWidth={2.4} aria-hidden />
          </Link>
        </div>
        <div className="pointer-events-auto flex items-center gap-4 text-sm">
          <span className="border-b-2 border-white pb-0.5 font-semibold">لك</span>
          <Link to="/discover" className="inline-flex items-center justify-center text-white/60 coarse:min-h-11 coarse:min-w-11">تتابع</Link>
        </div>
        {/* The streak opens your day, not your account. Tapping a number to
            find out where that number came from is the only thing this chip
            can mean, and /today is the page that answers it. */}
        <Link
          to="/today"
          aria-label={`سلسلتك: ${streakDays}`}
          className="pointer-events-auto flex items-center justify-center gap-1 font-display coarse:min-h-11 coarse:min-w-11 text-sm not-italic text-accent"
        >
          <Zap className="h-4 w-4 fill-current" />
          <span className="tabular-nums">{streakDays}</span>
        </Link>
      </header>

      {isPending ? (
        <div className="flex min-h-[100dvh] items-center justify-center">
          <IngleezyMark animate className="h-12 text-periwinkle" label="جارٍ التحميل" />
        </div>
      ) : items.length === 0 ? (
        <EmptyFeed />
      ) : (
        <ul className="h-[100dvh] snap-y snap-mandatory overflow-y-auto overscroll-y-contain">
          {items.map(({ video }) => (
            <li key={video.id} className="relative h-[100dvh] snap-start snap-always">
              <Clip video={video} />
            </li>
          ))}
        </ul>
      )}

      <AppDock />
    </div>
  );
};

/**
 * One clip. The thumbnail stands in until the learner taps play — autoplaying
 * an embed per card would burn data on a phone and is the single fastest way
 * to make a feed feel expensive to open.
 */
function Clip({ video }: { video: { id: string; title: string; title_arabic: string | null; thumbnail_url: string | null; duration_seconds: number | null } }) {
  const mins = video.duration_seconds
    ? `${Math.floor(video.duration_seconds / 60)}:${String(video.duration_seconds % 60).padStart(2, "0")}`
    : null;

  return (
    <>
      {video.thumbnail_url ? (
        <img
          src={video.thumbnail_url}
          alt=""
          aria-hidden
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-primary via-primary to-periwinkle" />
      )}
      <div
        aria-hidden
        className="absolute inset-0 bg-[linear-gradient(rgba(6,10,18,0.55)_0%,transparent_22%,transparent_45%,rgba(6,10,18,0.92)_100%)]"
      />

      <Link
        to={`/discover/${video.id}`}
        aria-label={`شغّل ${video.title}`}
        className="absolute inset-0 z-10 grid place-items-center"
      >
        <span className="grid h-16 w-16 place-items-center rounded-full bg-black/45 backdrop-blur">
          <Play className="h-7 w-7 fill-white" />
        </span>
      </Link>

      {/* Verbs, applied to this clip. This rail is why the hub lists could go. */}
      <div className="absolute bottom-40 end-2 z-20 grid gap-4">
        <RailButton icon={Bookmark} label="احفظ" to={`/discover/${video.id}`} />
        <RailButton icon={MessageCircleQuestion} label="اسأل" to="/how-do-i-say" />
        <RailButton icon={Captions} label="النص" to={`/discover/${video.id}`} />
        <RailButton icon={RotateCcw} label="أعد" to={`/discover/${video.id}`} />
      </div>

      <div className="absolute inset-x-0 bottom-28 z-20 px-3.5">
        {mins && (
          <span className="mb-2 inline-block rounded bg-black/50 px-2 py-0.5 font-display text-[10px] not-italic tabular-nums">
            {mins}
          </span>
        )}
        <p dir="ltr" className="font-english text-[19px] font-semibold leading-snug">
          {video.title}
        </p>
        {video.title_arabic && (
          <p className="mt-1 text-[13px] text-white/75">{video.title_arabic}</p>
        )}
      </div>
    </>
  );
}

function RailButton({
  icon: Icon,
  label,
  to,
}: {
  icon: typeof Bookmark;
  label: string;
  to: string;
}) {
  return (
    <Link to={to} aria-label={label} className="grid justify-items-center gap-1 coarse:min-w-11">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-black/45 backdrop-blur">
        <Icon className="h-5 w-5" />
      </span>
      <span className="text-[9px] text-white/85">{label}</span>
    </Link>
  );
}

/**
 * An empty feed is the real risk of this whole format — a video app with no
 * videos is worse than a list. So the empty state does not apologise; it hands
 * over the two things that work without a library behind them.
 */
function EmptyFeed() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-8 text-center">
      <IngleezyMark className="h-14 text-periwinkle" />
      <div>
        <p className="text-lg font-semibold">لا توجد مقاطع جديدة الآن</p>
        <p className="mt-1 text-sm text-white/60">
          ارفع مقطعاً تحبه وحوّله إلى درس، أو اختر مهارة تتدرب عليها.
        </p>
      </div>
      <div className="flex gap-2.5">
        <Link
          to="/tutor-upload"
          className="inline-flex items-center justify-center rounded-xl bg-periwinkle px-4 py-2.5 text-sm font-semibold text-[#0E131C] coarse:min-h-11"
        >
          ارفع مقطعاً
        </Link>
        <Link
          to="/library"
          className={cn(
            "inline-flex items-center justify-center rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold coarse:min-h-11",
            "transition-colors active:bg-white/10",
          )}
        >
          اختر مهارة
        </Link>
      </div>
    </div>
  );
}

export default Feed;
