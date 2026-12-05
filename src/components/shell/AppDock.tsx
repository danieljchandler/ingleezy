import { Link, useLocation } from "react-router-dom";
import { Play, BookOpen, MessageCircle, Layers, Plus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Four tabs: what to watch, what to learn from, who to talk to, and what
 * you have kept.
 *
 *   المقاطع — the clips feed. The app's front door (Landing when signed out).
 *   المكتبة — everything you learn *from*: the four skills, stories, games,
 *             and the link to the Today daily plan (/today).
 *   تكلّم   — everything you *say*: the tutor, "how do I say…", pronunciation.
 *   كلماتي  — everything you *keep*: saved words and phrases, review, mistakes.
 *
 * It replaced a five-slot dock (الرئيسية · المهارات · اليوم · اسأل · ألعاب)
 * whose slots overlapped: "ask" had four entry points across the app, games
 * sat both here and on the chooser, and the feed and the daily plan competed
 * for "home". Four slots also leave each Arabic label room at 13px instead of
 * 10px.
 *
 * Each slot owns a set of routes, so the tab stays lit on the pages it leads
 * to (/pronunciation lights تكلّم, /library and /stories light المكتبة).
 *
 * Profile is absent on purpose: it lives in the emblem, top-start, where it
 * never moves.
 *
 * In the middle sits أضِف, Hikaya's plus: not a place but a start, so it is
 * drawn as a button. It opens /add, where an admin pastes a TikTok link and
 * the video lands in Discover with its transcription under way.
 */

interface Slot {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes that light this tab. "/" only ever matches exactly. */
  owns: string[];
  tourId: string;
  /** Drawn as a button rather than a tab: it starts something. */
  primary?: boolean;
}

const SLOTS: Slot[] = [
  // tourId stays "nav-today" while OnboardingTour.tsx (outside this step's scope) queries it.
  { to: "/", label: "المقاطع", icon: Play, owns: ["/", "/feed"], tourId: "nav-today" },
  {
    to: "/library",
    label: "المكتبة",
    icon: BookOpen,
    owns: [
      "/library", "/discover", "/listening", "/listen", "/reading",
      "/reading-library", "/stories", "/write", "/vocab-games", "/souq-news",
      "/tutor-upload", "/curriculum", "/learn",
    ],
    tourId: "nav-library",
  },
  { to: "/add", label: "أضِف", icon: Plus, owns: ["/add"], tourId: "nav-add", primary: true },
  {
    to: "/talk",
    label: "تكلّم",
    icon: MessageCircle,
    owns: ["/talk", "/conversation", "/how-do-i-say", "/pronunciation", "/sounds", "/saved-chats"],
    tourId: "nav-talk",
  },
  {
    to: "/my-words",
    label: "كلماتي",
    icon: Layers,
    owns: ["/my-words", "/set-phrases", "/mistakes", "/translate"],
    tourId: "nav-words",
  },
];

/** Whether `pathname` belongs to a slot. Exported for the tests. */
export function slotOwns(owns: string[], pathname: string): boolean {
  return owns.some((prefix) =>
    prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Routes that take the whole screen: playback, review, quizzes, pronunciation
 * drills, the tutor chat, auth, admin. A dock over a video is four taps
 * waiting to be hit by mistake, and under the tutor chat or the pronunciation
 * drill it would sit on top of the microphone.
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
  /^\/auth$/,
  /^\/onboarding$/,
  /^\/reset-password$/,
  /^\/admin(\/|$)/,
  /^\/set-phrases\/practice/,
  /^\/set-phrases\/review/,
  /^\/today\/story/,
];

export function shouldShowDock(pathname: string) {
  return !HIDE_PATTERNS.some((re) => re.test(pathname));
}

export function AppDock({ className }: { className?: string }) {
  const { pathname } = useLocation();
  if (!shouldShowDock(pathname)) return null;

  // A floating white bar, inset from the screen edges, with the current tab
  // as a firoza pill: Dafi's tab bar. It floats because the page's washes and
  // cards run under it, and a bar welded to the edge would cut them off.
  return (
    <nav
      aria-label="التنقل الرئيسي"
      className={cn("fixed inset-x-3 z-40 mx-auto max-w-md sm:inset-x-4", className)}
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
    >
      <ul className="grid h-[68px] grid-cols-5 gap-1 rounded-[28px] bg-card p-2 shadow-elegant ring-1 ring-border/60">
        {SLOTS.map(({ to, label, icon: Icon, owns, tourId, primary }) => {
          const active = slotOwns(owns, pathname);
          return (
            <li key={to} data-tour={tourId} className="min-w-0">
              <Link
                to={to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-0.5 rounded-[20px] text-[12px] leading-4 transition-colors",
                  active
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {primary && !active ? (
                  <span className="grid h-7 w-10 place-items-center rounded-lg bg-primary text-primary-foreground">
                    <Icon className="h-5 w-5" strokeWidth={2.6} aria-hidden />
                  </span>
                ) : (
                  // Same h-7 box as the Add tab's pill, so all five labels sit on one line.
                  <span className="grid h-7 place-items-center">
                    <Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
                  </span>
                )}
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
