import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Play } from "lucide-react";
import { BandTile, WordArt } from "@/components/caption";
import { Skeleton } from "@/components/ui/skeleton";
import type { TodayTask } from "@/hooks/useTodayQueue";
import type { DiscoverVideo } from "@/hooks/useDiscoverVideos";
import { AR } from "@/lib/strings";
import { TASK_WORD } from "@/lib/taskWords";
import { markTaskCompletedToday } from "@/lib/todayCompletion";
import { formatDuration } from "@/lib/videoEmbed";

interface TodayHeroProps {
  /** The plan's next step, or undefined once everything today is done. */
  next: TodayTask | undefined;
  /** Today's clip, for when the next step is to watch it. */
  video: DiscoverVideo | null;
  /** The clip is still being looked up, so the next step is not known yet. */
  isLoading: boolean;
}

/**
 * Today's one next step, as big as the page allows.
 *
 * When it is the day's clip it is the clip's own picture with a play button;
 * any other step is a block of colour with its English name. Only one thing is
 * ever here, so the first tap of the day is never a decision.
 */
export function TodayHero({ next, video, isLoading }: TodayHeroProps) {
  if (isLoading) {
    return (
      <div role="status" aria-label="جارٍ التحميل">
        <Skeleton className="h-[280px] w-full rounded-[28px] lg:h-[420px]" />
      </div>
    );
  }

  if (!next) {
    return (
      <section className="flex min-h-[184px] flex-col justify-end rounded-[28px] bg-card p-5">
        <Check className="mb-3 h-8 w-8 text-success-ink" aria-hidden />
        <h2 className="font-sans text-xl font-semibold leading-8">أنجزت كل مهام اليوم</h2>
        <p className="text-[13px] leading-5 text-muted-foreground">{AR.today.planDoneBody}</p>
      </section>
    );
  }

  if (next.id === "listening" && video) return <ClipHero task={next} video={video} />;

  return (
    <BandTile
      to={next.route}
      title={next.title}
      titleAs="h2"
      subtitle={AR.today.minutes(next.estMinutes)}
      word={TASK_WORD[next.id]}
      tone="red"
      size="lead"
      badge={AR.today.next}
      className="lg:min-h-[320px]"
    />
  );
}

function ClipHero({ task, video }: { task: TodayTask; video: DiscoverVideo }) {
  // A dead thumbnail is common for reposted clips; the drawn word stands in.
  const [broken, setBroken] = useState(false);
  const facts = [
    video.cefr_level,
    video.duration_seconds ? formatDuration(video.duration_seconds) : null,
  ].filter(Boolean);

  return (
    <Link
      to={task.route}
      // The video page has no completion event of its own, so opening the clip
      // is the only signal there is. Every other task marks itself.
      onClick={() => markTaskCompletedToday("listening")}
      className="group block overflow-hidden rounded-[28px] bg-card text-foreground no-underline transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span className="relative block aspect-[16/10] w-full overflow-hidden bg-muted lg:aspect-square">
        {video.thumbnail_url && !broken ? (
          <img
            src={video.thumbnail_url}
            alt=""
            onError={() => setBroken(true)}
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02] motion-reduce:transition-none"
          />
        ) : (
          <span className="flex h-full items-center p-6 [container-type:inline-size]">
            <WordArt word={TASK_WORD.listening} arabic="شاهد" max={8} className="w-full text-center text-muted-foreground" />
          </span>
        )}
      </span>
      <span className="flex items-center gap-4 p-4">
        <span className="min-w-0 flex-1">
          <h2 className="font-sans text-lg font-semibold leading-7">{task.title}</h2>
          <span className="line-clamp-2 text-[15px] leading-snug">
            <bdi dir="ltr" className="font-english">{video.title}</bdi>
          </span>
          {facts.length > 0 && (
            <span className="mt-0.5 block text-[13px] leading-5 tabular-nums text-muted-foreground">
              <bdi dir="ltr">{facts.join(" · ")}</bdi>
            </span>
          )}
        </span>
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
          {/* A play arrow points along the film, not along the text. */}
          <Play className="h-6 w-6 translate-x-0.5 fill-current" aria-hidden />
        </span>
      </span>
    </Link>
  );
}
