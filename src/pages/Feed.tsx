import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Captions, Heart, Play, Plus, Sparkles, Zap, type LucideIcon } from "lucide-react";
import { AppDock } from "@/components/shell/AppDock";
import { VideoThumbnail } from "@/components/discover/VideoThumbnail";
import { Button } from "@/components/ui/button";
import { useAiAssistant, usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDiscoverFeed } from "@/hooks/useDiscoverFeed";
import type { DiscoverVideo } from "@/hooks/useDiscoverVideos";
import { useIsVideoLiked, useLikeVideo, useUnlikeVideo } from "@/hooks/useVideoLikes";
import { useSwipeSurfaces } from "@/hooks/useSwipeSurfaces";
import { useAuth } from "@/hooks/useAuth";
import { useReviewStreak } from "@/hooks/useReviewStreak";
import { supabase } from "@/integrations/supabase/client";
import { IngleezyMark } from "@/components/brand/IngleezyMark";
import { AppShell } from "@/components/layout/AppShell";
import { LandingHero } from "@/components/LandingHero";
import { Footer } from "@/components/Footer";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/videoEmbed";
import { hasArabic } from "@/lib/watch";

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
 * The action rail works on the clip in front of you: like it, ask about it,
 * open its transcript. Playing one opens /discover/:id, which needs the whole
 * screen for the lines under the video, so what the feed owes the learner is
 * the way back: the same clips, in the same order, on the one they left.
 */

/** The clips of the last visit and where it stopped, so coming back is not starting again. */
let lastVisit: { seed: number; clipId: string | null; at: number } | null = null;
const VISIT_MS = 30 * 60 * 1000;

const Feed = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const [resumed] = useState(() => (lastVisit && Date.now() - lastVisit.at < VISIT_MS ? lastVisit : null));
  const [seed] = useState(() => resumed?.seed ?? Math.floor(Math.random() * 100000));
  const { data: feed, isError, isFetching, refetch } = useDiscoverFeed(seed);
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

  // Watching a clip re-ranks the feed. The clips already on screen keep their
  // order for the length of a visit, or they would move under the learner.
  const [items, setItems] = useState(feed?.items);
  if (!items && feed) setItems(feed.items);

  const list = useRef<HTMLUListElement>(null);
  const startAt = Math.max(0, items?.findIndex(({ video }) => video.id === resumed?.clipId) ?? 0);
  const [scrolledTo, setScrolledTo] = useState<number | null>(null);
  const current = scrolledTo ?? startAt;
  const hasClips = !!items?.length;
  // The list is on screen only once both the session and the clips are known.
  const listShown = hasClips && isAuthenticated && !authLoading;
  // Read when the list appears, which is more than once: opening a clip hides
  // this page while the player loads, and a hidden list forgets its place.
  const place = useRef(current);
  place.current = current;
  useLayoutEffect(() => {
    if (listShown && list.current) list.current.scrollTop = place.current * list.current.clientHeight;
  }, [listShown]);

  const clip = items?.[current]?.video;
  useEffect(() => {
    if (clip) lastVisit = { seed, clipId: clip.id, at: Date.now() };
  }, [clip, seed]);

  // The player's code, fetched while the learner is still choosing.
  useEffect(() => {
    if (hasClips) import("./DiscoverVideo").catch(() => {});
  }, [hasClips]);

  usePageAiContext(
    useMemo(
      () =>
        clip
          ? {
              kind: "video" as const,
              title: clip.title,
              summary: "The home feed of short English clips. This is the clip on the learner's screen, not playing yet.",
              content: clip.title_arabic ? `${clip.title} (${clip.title_arabic})` : clip.title,
            }
          : null,
      [clip],
    ),
  );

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
          <Link to="/discover" className="inline-flex min-h-11 min-w-11 items-center justify-center text-white/75">اكتشف</Link>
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

      {items?.length ? (
        <ul
          ref={list}
          onScroll={(e) => setScrolledTo(Math.round(e.currentTarget.scrollTop / Math.max(1, e.currentTarget.clientHeight)))}
          className="h-[100dvh] snap-y snap-mandatory overflow-y-auto overscroll-y-contain"
        >
          {items.map(({ video }, i) => (
            <li key={video.id} className="relative h-[100dvh] snap-start snap-always lg:grid lg:place-items-center">
              <Clip
                video={video}
                eager={i === startAt}
                // The feed already holds the whole row, so the player opens with it.
                onOpen={() => queryClient.setQueryData(["discover-video", video.id], video)}
              />
            </li>
          ))}
        </ul>
      ) : items ? (
        <EmptyFeed />
      ) : isError ? (
        <FeedError onRetry={() => void refetch()} retrying={isFetching} />
      ) : (
        <div className="flex min-h-[100dvh] items-center justify-center">
          <IngleezyMark animate className="h-12 text-primary" label="جارٍ التحميل" />
        </div>
      )}

      <AppDock />
    </div>
  );
};

/**
 * One clip. The still stands in until the learner taps play: autoplaying an
 * embed per card would burn data on a phone, and a player inside the feed
 * would take the swipe that moves to the next clip.
 *
 * On a wide screen it is an upright card with its buttons beside it, instead
 * of a small still stretched across the window.
 */
function Clip({ video, eager, onOpen }: { video: DiscoverVideo; eager: boolean; onOpen: () => void }) {
  const { openChat } = useAiAssistant();
  const to = `/discover/${video.id}`;
  const arabicTitle = hasArabic(video.title);

  return (
    <div className="relative h-full lg:aspect-[9/16] lg:h-[calc(100dvh-3rem)] lg:max-h-[56rem]">
      <div className="relative h-full overflow-hidden bg-card lg:rounded-[28px]">
        <VideoThumbnail
          src={video.thumbnail_url}
          sources={video}
          alt=""
          decorative
          loading={eager ? "eager" : "lazy"}
          className="absolute inset-0"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-[linear-gradient(rgba(6,10,18,0.55)_0%,transparent_22%,transparent_45%,rgba(6,10,18,0.92)_100%)]"
        />

        <Link
          to={to}
          onClick={onOpen}
          aria-label={`شغّل ${video.title}`}
          className="absolute inset-0 z-10 grid place-items-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="grid h-16 w-16 place-items-center rounded-full bg-black/45 backdrop-blur">
            <Play className="h-7 w-7 fill-white" aria-hidden />
          </span>
        </Link>

        <div className="pointer-events-none absolute inset-x-0 bottom-28 z-20 pe-20 ps-3.5 lg:bottom-6 lg:px-5">
          {!!video.duration_seconds && (
            <span dir="ltr" className="mb-2 inline-block rounded bg-black/50 px-2 py-0.5 font-english text-xs tabular-nums">
              {formatDuration(video.duration_seconds)}
            </span>
          )}
          <p
            dir={arabicTitle ? "rtl" : "ltr"}
            className={cn("line-clamp-3 text-start text-[19px] font-semibold leading-snug", !arabicTitle && "font-english")}
          >
            {video.title}
          </p>
          {video.title_arabic && <p data-no-translate className="mt-1 line-clamp-2 text-[13px] text-white/80">{video.title_arabic}</p>}
        </div>
      </div>

      <div className="absolute bottom-32 end-2 z-20 grid gap-4 lg:-end-20 lg:bottom-6">
        <LikeAction videoId={video.id} />
        <RailButton icon={Sparkles} label="اسأل" onClick={() => openChat()} />
        <RailButton icon={Captions} label="النص" to={to} onClick={onOpen} />
      </div>
    </div>
  );
}

function LikeAction({ videoId }: { videoId: string }) {
  const liked = useIsVideoLiked(videoId);
  const like = useLikeVideo();
  const unlike = useUnlikeVideo();
  return (
    <RailButton
      icon={Heart}
      label="أعجبني"
      pressed={liked}
      disabled={like.isPending || unlike.isPending}
      onClick={() =>
        (liked ? unlike : like).mutate(videoId, { onError: () => void toast.error("تعذّر تحديث الإعجاب") })
      }
    />
  );
}

/** One thing to do to this clip. A link when it goes somewhere, a button when it does something here. */
function RailButton({
  icon: Icon,
  label,
  to,
  pressed,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  to?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const className = "grid min-w-12 justify-items-center gap-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const body = (
    <>
      <span
        className={cn(
          "grid h-11 w-11 place-items-center rounded-full backdrop-blur",
          pressed ? "bg-white text-black" : "bg-black/45 lg:bg-white/10",
        )}
      >
        <Icon className={cn("h-5 w-5", pressed && "fill-current")} aria-hidden />
      </span>
      <span className="text-[11px] leading-4 text-white">{label}</span>
    </>
  );
  return to ? (
    <Link to={to} onClick={onClick} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" aria-pressed={pressed} disabled={disabled} onClick={onClick} className={className}>
      {body}
    </button>
  );
}

/** The feed did not load, which is not the same as there being no clips. */
function FeedError({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div role="alert" className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-8 text-center">
      <div>
        <p className="text-lg font-semibold">تعذّر تحميل المقاطع</p>
        <p className="mt-1 text-sm text-white/70">تحقّق من اتصالك ثم حاول مرة أخرى.</p>
      </div>
      <Button onClick={onRetry} disabled={retrying}>
        حاول مرة أخرى
      </Button>
    </div>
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
      <IngleezyMark className="h-14 text-primary" />
      <div>
        <p className="text-lg font-semibold">لا توجد مقاطع جديدة الآن</p>
        <p className="mt-1 text-sm text-white/70">
          ارفع مقطعاً تحبه وحوّله إلى درس، أو اختر مهارة تتدرب عليها.
        </p>
      </div>
      <div className="flex gap-2.5">
        <Link
          to="/tutor-upload"
          className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
        >
          ارفع مقطعاً
        </Link>
        <Link
          to="/library"
          className={cn(
            "inline-flex min-h-11 items-center justify-center rounded-2xl border border-white/25 px-5 text-sm font-semibold",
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
