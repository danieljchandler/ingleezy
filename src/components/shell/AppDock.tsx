import { Link, useLocation } from "react-router-dom";
import { GraduationCap, Layers, Play, Sparkles, User, type LucideIcon } from "lucide-react";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { useHideAskAiFab } from "@/hooks/useAskAiFab";
import { useAuth } from "@/hooks/useAuth";
import { useSRSStats } from "@/hooks/useSRSStats";
import { cn } from "@/lib/utils";

/**
 * Five slots, because five is what a thumb can hit.
 *
 *   المقاطع: the clips feed, the app's front door.
 *   تعلّم:   the four skills, words and grammar, and everything filed under them.
 *   اسأل:    the assistant. A button, not a place: it opens over any page.
 *   مراجعة:  the cards that are due, with their count.
 *   أنا:     you: your words, progress, saved things and settings.
 *
 * On a phone it is a floating bar. From `lg` the same five stand up into a
 * rail along the inline start (the right in Arabic), because a bar pinned to
 * the bottom of a wide window is as far from the content as it can be. Same
 * markup and order; CSS decides which way it runs.
 *
 * Add used to hold the middle. It is on the feed's header and on Learn now;
 * asking is the thing a learner reaches for on every page.
 */

interface Slot {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes that light this tab. "/" only ever matches exactly. */
  owns: string[];
  tourId: string;
  /** Wears the count of cards waiting. */
  badge?: boolean;
}

const SLOTS: Slot[] = [
  { to: "/", label: "المقاطع", icon: Play, owns: ["/", "/feed"], tourId: "nav-feed" },
  {
    to: "/library",
    label: "تعلّم",
    icon: GraduationCap,
    owns: [
      "/library", "/skills", "/today", "/discover", "/listening", "/listen", "/reading",
      "/reading-library", "/stories", "/write", "/play", "/vocab-games", "/battles",
      "/daily-challenge", "/souq-news", "/tutor-upload", "/add", "/curriculum", "/learn",
      "/sounds", "/set-phrases", "/everyday-phrases", "/words-you-know", "/grammar", "/monologue", "/clips", "/camera",
      "/how-do-i-say", "/translate", "/culture-guide", "/meme", "/learn-from-x",
    ],
    tourId: "nav-library",
  },
  { to: "/review", label: "مراجعة", icon: Layers, owns: ["/review"], tourId: "nav-review", badge: true },
  {
    to: "/me",
    label: "أنا",
    icon: User,
    owns: [
      "/me", "/my-words", "/progress", "/profile", "/analytics", "/mistakes", "/settings",
      "/friends", "/leaderboard", "/pricing", "/liked-videos", "/saved-chats", "/translate/saved",
    ],
    tourId: "nav-me",
  },
];

/** Whether `pathname` belongs to a slot. Exported for the tests. */
export function slotOwns(owns: string[], pathname: string): boolean {
  return owns.some((prefix) =>
    prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** The one lit tab: the longest matching prefix wins, so /translate/saved is yours and /translate is a tool. */
export function activeSlot(pathname: string): string | null {
  let best: { to: string; length: number } | null = null;
  for (const { to, owns } of SLOTS) {
    for (const prefix of owns) {
      if (slotOwns([prefix], pathname) && prefix.length > (best?.length ?? 0)) best = { to, length: prefix.length };
    }
  }
  return best?.to ?? null;
}

/**
 * Routes that take the whole screen: playback, review, quizzes, pronunciation
 * drills, the tutor call, auth, admin, print. A dock over a video is five taps
 * waiting to be hit by mistake, and under a drill it would sit on the
 * microphone.
 */
const HIDE_PATTERNS: RegExp[] = [
  /^\/discover\/[^/]+/,
  /^\/conversation$/,
  /^\/pronunciation$/,
  /^\/review(\/|$)/,
  /^\/quiz(\/|$)/,
  /^\/stories\/[^/]+/,
  /^\/learn\/[^/]+/,
  /^\/battles\/[^/]+/,
  /^\/listen\/[^/]+/,
  /^\/sounds\/[^/]+/,
  /^\/placement(\/|$)/,
  /^\/auth$/,
  /^\/onboarding$/,
  /^\/reset-password$/,
  /^\/admin(\/|$)/,
  /^\/print(\/|$)/,
  /^\/set-phrases\/practice/,
  /^\/set-phrases\/review/,
  /^\/today\/story/,
];

export function shouldShowDock(pathname: string) {
  return !HIDE_PATTERNS.some((re) => re.test(pathname));
}

/**
 * Whether the dock is on screen: the route policy above, and being signed in.
 * A visitor has no reviews, no profile and no assistant, so for them it would
 * be a row of doors that all open on the sign-in form.
 *
 * The dock, AppShell (which clears room for it) and PageCorner (which puts the
 * home button back when it is gone) all ask here, so they cannot drift.
 */
export function useDockVisible() {
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuth();
  return isAuthenticated && shouldShowDock(pathname);
}

const SLOT_CLASS = cn(
  "flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-[20px] text-[12px] leading-4 no-underline transition-colors",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  "lg:h-[68px]",
);

export function AppDock({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const { data: srs } = useSRSStats();
  const due = srs?.totalDueNow ?? 0;
  const visible = useDockVisible();
  const { openChat } = useAiAssistant();
  // Before the early return, so the hook order never changes.
  useHideAskAiFab(visible);

  if (!visible) return null;

  const active = activeSlot(pathname);

  const tab = ({ to, label, icon: Icon, tourId, badge }: Slot) => (
    <li key={to} data-tour={tourId} className="min-w-0">
      <Link
        to={to}
        aria-current={active === to ? "page" : undefined}
        className={cn(
          SLOT_CLASS,
          active === to
            ? "bg-primary font-semibold text-primary-foreground"
            : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <span className="relative grid h-7 place-items-center">
          <Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
          {badge && due > 0 && (
            <span className="absolute -end-3.5 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[11px] font-bold leading-none tabular-nums text-accent-foreground">
              <span aria-hidden>{due > 99 ? "99+" : due}</span>
              <span className="sr-only">{`${due} مستحقة للمراجعة`}</span>
            </span>
          )}
        </span>
        <span>{label}</span>
      </Link>
    </li>
  );

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className={cn(
        "fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-40 mx-auto max-w-md sm:inset-x-4",
        "lg:inset-x-auto lg:inset-y-0 lg:start-0 lg:mx-0 lg:w-24 lg:max-w-none",
        className,
      )}
    >
      <ul
        className={cn(
          "grid h-[68px] grid-cols-5 gap-1 rounded-[28px] bg-card p-2 shadow-elegant ring-1 ring-border/60",
          "lg:flex lg:h-full lg:flex-col lg:justify-center lg:gap-2 lg:rounded-none lg:p-3 lg:shadow-none",
        )}
      >
        {SLOTS.slice(0, 2).map(tab)}
        {/* Ask: the brand's red block, raised out of the bar. It opens the
            assistant over the page you are on, so it is a button. */}
        <li data-tour="nav-ask" className="min-w-0">
          <button
            type="button"
            aria-label="اسأل الذكاء"
            data-testid="dock-ask"
            data-feedback-ignore="true"
            onClick={() => openChat()}
            className={cn(SLOT_CLASS, "font-semibold text-foreground lg:hover:bg-muted")}
          >
            <span className="-mt-7 grid h-14 w-14 -rotate-3 place-items-center rounded-[18px] bg-accent text-accent-foreground shadow-elegant ring-4 ring-background transition-transform active:scale-95 lg:mt-0 lg:h-10 lg:w-10 lg:rounded-xl lg:shadow-none lg:ring-0">
              <Sparkles className="h-6 w-6 lg:h-5 lg:w-5" strokeWidth={2.25} aria-hidden />
            </span>
            <span>اسأل</span>
          </button>
        </li>
        {SLOTS.slice(2).map(tab)}
      </ul>
    </nav>
  );
}
