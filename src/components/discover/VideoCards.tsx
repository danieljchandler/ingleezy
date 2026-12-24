import { Play } from "lucide-react";
import { VideoThumbnail } from "@/components/discover/VideoThumbnail";
import type { DiscoverVideo } from "@/hooks/useDiscoverVideos";
import { comprehensionLabel, type ComprehensionBand } from "@/lib/comprehension";
import { formatDuration } from "@/lib/videoEmbed";
import { cn } from "@/lib/utils";
import { dialectName, hasArabic, videoLevel } from "@/lib/watch";

export interface ShelfVideo {
  video: DiscoverVideo;
  /** How much of it the learner knows, when that has been measured. */
  known?: { share: number; band?: ComprehensionBand };
  /** Why it was picked for this learner. */
  reason?: string | null;
}

interface CardProps {
  item: ShelfVideo;
  onOpen: (id: string) => void;
  /** Name the dialect too, on a shelf that mixes them. */
  showDialect?: boolean;
}

/** The whole card in one label: a button's label replaces what is inside it. */
const labelOf = (video: DiscoverVideo) => `فيديو: ${video.title} — ${video.dialect}, ${video.difficulty}`;

function Still({ video, eager, className }: { video: DiscoverVideo; eager?: boolean; className?: string }) {
  return (
    <span className={cn("relative block overflow-hidden bg-muted", className)}>
      <VideoThumbnail
        src={video.thumbnail_url}
        sources={video}
        alt=""
        decorative
        loading={eager ? "eager" : "lazy"}
        fallback={
          <span className="grid h-full w-full place-items-center">
            {!eager && <Play className="h-7 w-7 text-muted-foreground/50" aria-hidden />}
          </span>
        }
      />
      {!!video.duration_seconds && (
        <span
          dir="ltr"
          className="absolute bottom-2 end-2 rounded-md bg-black/75 px-1.5 py-0.5 font-english text-xs tabular-nums text-white"
        >
          {formatDuration(video.duration_seconds)}
        </span>
      )}
    </span>
  );
}

function Title({ video, className }: { video: DiscoverVideo; className?: string }) {
  const arabic = hasArabic(video.title);
  return (
    <span
      dir={arabic ? "rtl" : "ltr"}
      lang={arabic ? "ar" : "en"}
      className={cn("line-clamp-2 text-start [overflow-wrap:anywhere]", !arabic && "font-english", className)}
    >
      {video.title}
    </span>
  );
}

function Meta({ item, showDialect }: { item: ShelfVideo; showDialect?: boolean }) {
  const { video, known, reason } = item;
  const share = known ? Math.round(known.share * 100) : 0;
  // The feed's reason is often the same figure in words: once is enough.
  const showReason = reason && !(known && /%/.test(reason));
  return (
    <span className="mt-auto block pt-1.5 text-[13px] leading-5 text-muted-foreground">
      {showReason && <span className="block">{reason}</span>}
      <span className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="flex flex-wrap gap-x-1.5">
          <bdi>{videoLevel(video)}</bdi>
          {showDialect && <span>{dialectName(video.dialect)}</span>}
          {video.source === "hakiya" && <span>مقطع عربي</span>}
        </span>
        {known && (
          <span className="flex items-center gap-2 tabular-nums">
            <span aria-hidden className="block h-1 w-10 overflow-hidden rounded-full bg-foreground/15">
              <span className="block h-full bg-foreground" style={{ width: `${share}%` }} />
            </span>
            <span>{`تعرف ${share}%`}</span>
            {known.band && <span>{comprehensionLabel(known.band)}</span>}
          </span>
        )}
      </span>
    </span>
  );
}

/** The first video on the shelf: its picture, then its title, as one block. */
export function LeadVideo({ item, onOpen, showDialect }: CardProps) {
  const { video } = item;
  return (
    <button
      type="button"
      aria-label={labelOf(video)}
      onClick={() => onOpen(video.id)}
      className="group flex h-full w-full flex-col overflow-hidden rounded-[28px] bg-card text-start transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span className="relative block w-full">
        <Still video={video} eager className="aspect-video" />
        <span className="absolute start-4 top-4 grid h-14 w-14 place-items-center rounded-2xl bg-accent text-accent-foreground">
          <Play className="h-6 w-6 fill-current" aria-hidden />
        </span>
      </span>
      <span className="flex w-full flex-1 flex-col px-5 pb-4 pt-3.5">
        <Title video={video} className="text-xl font-bold leading-7 lg:text-2xl lg:leading-8" />
        {video.title_arabic && <span data-no-translate className="mt-0.5 line-clamp-1 text-[15px] leading-7">{video.title_arabic}</span>}
        <Meta item={item} showDialect={showDialect} />
      </span>
    </button>
  );
}

/**
 * Every other video. On a phone a ruled row with a small still; from `lg` a
 * card in the grid, or (`beside`) one of the rows that fill the lead's height.
 */
export function VideoRow({ item, onOpen, showDialect, beside = false }: CardProps & { beside?: boolean }) {
  const { video } = item;
  return (
    <button
      type="button"
      aria-label={labelOf(video)}
      onClick={() => onOpen(video.id)}
      className={cn(
        "group flex w-full gap-3 border-b border-border py-3 text-start",
        "focus-visible:rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        beside ? "lg:flex-1 lg:first:pt-0 lg:last:border-b-0 lg:last:pb-0" : "lg:h-full lg:flex-col lg:border-b-0 lg:py-0",
      )}
    >
      <Still
        video={video}
        className={cn(
          "h-[86px] w-[136px] shrink-0 rounded-2xl",
          beside ? "lg:h-auto lg:min-h-[86px] lg:[&>img]:absolute lg:[&>img]:inset-0" : "lg:aspect-video lg:h-auto lg:w-full",
        )}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <Title video={video} className="text-[15px] font-semibold leading-6 underline-offset-4 group-hover:underline" />
        {video.title_arabic && (
          <span data-no-translate className="line-clamp-1 text-[13px] leading-6 text-muted-foreground">{video.title_arabic}</span>
        )}
        <Meta item={item} showDialect={showDialect} />
      </span>
    </button>
  );
}
