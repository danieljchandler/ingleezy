import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { WordArt } from "@/components/caption";
import {
  ContinueEntry,
  clearContinue,
  formatRelativeTime,
  getContinue,
} from "@/lib/continueProgress";
import { useDialect } from "@/contexts/DialectContext";
import { useResumableLesson } from "@/hooks/useLessonProgress";

/**
 * How stale the server-side lesson row may be before the card stops offering it.
 *
 * The local entry expires after seven days inside `getContinue`; the
 * `lesson_progress` row behind the fallback had no cutoff at all, and the query
 * takes the most recent `in_progress` row whatever its date. A learner who
 * opened one lesson in January and never went back was still shown "Continue
 * lesson … 250d ago" in September, at the top of Home.
 *
 * Deliberately longer than the local seven days rather than equal to it: this
 * row is what makes resuming survive a new device, a cleared cache or a
 * fortnight away, and matching the local TTL would leave it with nothing to do.
 */
const RESUMABLE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const KIND_META: Record<
  ContinueEntry["kind"],
  { word: string; label: string }
> = {
  story: { word: "Story", label: "القصة" },
  video: { word: "Video", label: "الفيديو" },
  lesson: { word: "Lesson", label: "الدرس" },
};

export const ContinueCard = () => {
  const navigate = useNavigate();
  const { activeDialect } = useDialect();
  const [entry, setEntry] = useState<ContinueEntry | null>(() => getContinue());
  const { data: resumable } = useResumableLesson(activeDialect);
  // Dismissing clears localStorage, but the server row survives by design — the
  // learner really is mid-lesson — so without this the card reappears instantly
  // and the button looks broken. Keyed on the dismissed route rather than a
  // session-wide flag, so starting a different lesson (or switching dialect)
  // shows the card again instead of suppressing it for the whole visit.
  const [dismissedRoute, setDismissedRoute] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setEntry(getContinue());
    window.addEventListener("ingleezy:continue-changed", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("ingleezy:continue-changed", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // localStorage is the fast path — it's instant on load and works signed-out —
  // but it holds one entry with a 7-day TTL and doesn't cross devices. Fall back
  // to the server-side lesson progress so resuming survives a new device or a
  // cleared cache.
  const localEntry =
    entry && (!entry.dialect || entry.dialect === activeDialect) ? entry : null;
  const freshResumable =
    resumable && Date.now() - new Date(resumable.updatedAt).getTime() <= RESUMABLE_MAX_AGE_MS
      ? resumable
      : null;
  const candidate: ContinueEntry | null = localEntry ?? (freshResumable
    ? {
        kind: "lesson",
        route: `/learn/${freshResumable.lessonId}`,
        title: freshResumable.title,
        subtitle: freshResumable.wordsTotal
          ? `الخطوة ${Math.min(freshResumable.lastWordIndex + 1, freshResumable.wordsTotal)} من ${freshResumable.wordsTotal}`
          : undefined,
        dialect: activeDialect,
        updatedAt: new Date(freshResumable.updatedAt).getTime(),
      }
    : null);

  const resolved = candidate && candidate.route !== dismissedRoute ? candidate : null;
  if (!resolved) return null;

  const { word, label } = KIND_META[resolved.kind];

  return (
    <div className="flex w-full items-stretch overflow-hidden rounded-3xl bg-card transition-colors hover:bg-muted">
      <button
        type="button"
        onClick={() => navigate(resolved.route)}
        aria-label={`تابع ${label}: ${resolved.title}`}
        className="flex min-w-0 flex-1 items-center gap-3 p-4 text-start"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] leading-5 text-muted-foreground">
            <span className="font-semibold text-foreground">تابع {label}</span>{" "}
            <span>· {formatRelativeTime(resolved.updatedAt)}</span>
          </span>
          <span className="block truncate text-[15px] font-semibold leading-6">{resolved.title}</span>
          {resolved.subtitle && (
            <span className="block truncate text-[13px] leading-5 text-muted-foreground">{resolved.subtitle}</span>
          )}
        </span>
        <span className="block w-20 shrink-0 [container-type:inline-size]">
          <WordArt word={word} arabic={label} max={1.6} className="text-start" />
        </span>
      </button>
      <button
        type="button"
        onClick={() => {
          clearContinue();
          setEntry(null);
          setDismissedRoute(resolved.route);
        }}
        className="grid w-11 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground"
        aria-label="أخفِ"
        title="أخفِ"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
};
