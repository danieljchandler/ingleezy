import { Link } from "react-router-dom";
import { Play } from "lucide-react";

export interface SavedMoment {
  moment_video_id?: string | null;
  moment_start_ms?: number | null;
  moment_title?: string | null;
}

/** Where a saved word was heard: back to the clip, at the second it was said. */
export function SavedMomentBlock({ moment }: { moment: SavedMoment }) {
  if (!moment.moment_video_id) return null;
  const seconds = Math.max(0, Math.floor((moment.moment_start_ms ?? 0) / 1000));
  return (
    <Link
      to={`/discover/${moment.moment_video_id}?t=${seconds}`}
      data-testid="saved-moment"
      className="flex min-h-14 items-center gap-3 rounded-2xl bg-card px-4 py-2.5 text-start no-underline transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
        <Play className="h-4 w-4 fill-current" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">شاهد اللحظة</span>
        {moment.moment_title && (
          <span dir="auto" data-no-translate className="block truncate text-[13px] leading-5 text-muted-foreground">
            {moment.moment_title}
          </span>
        )}
      </span>
    </Link>
  );
}
