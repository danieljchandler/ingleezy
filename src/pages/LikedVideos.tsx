import { useNavigate } from "react-router-dom";
import { Heart, Loader2, Play } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { LoadError } from "@/components/discover/LoadError";
import { VideoThumbnail } from "@/components/discover/VideoThumbnail";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import type { DiscoverVideo } from "@/hooks/useDiscoverVideos";
import { useLikedVideos } from "@/hooks/useVideoLikes";
import { PAGE_HINTS } from "@/lib/pageHints";
import { arCount } from "@/lib/strings";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/videoEmbed";
import { dialectName, hasArabic, videoLevel } from "@/lib/watch";

const LikedVideoCard = ({ video, onClick }: { video: DiscoverVideo; onClick: () => void }) => {
  const arabic = hasArabic(video.title);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full overflow-hidden rounded-3xl bg-card text-start transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative w-32 shrink-0 overflow-hidden bg-muted sm:w-40">
        <div className="absolute inset-0">
          <VideoThumbnail
            src={video.thumbnail_url}
            sources={video}
            alt=""
            decorative
            fallback={
              <span className="grid h-full w-full place-items-center">
                <Play className="h-7 w-7 text-muted-foreground/50" aria-hidden />
              </span>
            }
          />
        </div>
        {!!video.duration_seconds && (
          <span
            dir="ltr"
            className="absolute bottom-1.5 end-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-english text-xs tabular-nums text-white"
          >
            {formatDuration(video.duration_seconds)}
          </span>
        )}
      </div>
      <div className="min-h-24 min-w-0 flex-1 px-4 py-3">
        <p
          dir={arabic ? "rtl" : "ltr"}
          lang={arabic ? "ar" : "en"}
          className={cn(
            "line-clamp-2 text-start font-semibold leading-6 text-foreground [overflow-wrap:anywhere]",
            !arabic && "font-english",
          )}
        >
          {video.title}
        </p>
        {video.title_arabic && (
          <p data-no-translate className="mt-0.5 line-clamp-1 text-sm leading-6 text-muted-foreground">{video.title_arabic}</p>
        )}
        <p className="mt-1 flex flex-wrap gap-x-1.5 text-[13px] leading-5 text-muted-foreground">
          <bdi>{videoLevel(video)}</bdi>
          <span>{dialectName(video.dialect)}</span>
        </p>
      </div>
    </button>
  );
};

const LikedVideos = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { data: videos, isLoading, isError, isFetching, refetch } = useLikedVideos();

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader
        section="المكتبة"
        title="فيديوهات أعجبتني"
        word="Liked"
        hint={PAGE_HINTS["liked-videos"]}
        subtitle={
          videos?.length
            ? arCount(videos.length, {
                one: "فيديو واحد أعجبك",
                two: "فيديوهان أعجباك",
                few: "فيديوهات أعجبتك",
                many: "فيديو أعجبك",
              })
            : undefined
        }
      />

      {!isAuthenticated ? (
        <EmptyState
          title="سجّل الدخول لرؤية الفيديوهات التي أعجبتك"
          action={<Button onClick={() => navigate("/auth")}>تسجيل الدخول</Button>}
        />
      ) : isLoading ? (
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">جارٍ التحميل…</span>
        </div>
      ) : isError && !videos ? (
        <LoadError title="تعذّر تحميل الفيديوهات" onRetry={() => void refetch()} retrying={isFetching} />
      ) : videos && videos.length > 0 ? (
        <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
          {videos.map((video) => (
            <LikedVideoCard key={video.id} video={video} onClick={() => navigate(`/discover/${video.id}`)} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Heart}
          title="لا فيديوهات بعد"
          body="المس القلب على أي فيديو ليُحفظ هنا."
          action={<Button onClick={() => navigate("/discover")}>تصفّح المقاطع</Button>}
        />
      )}
    </AppShell>
  );
};

export default LikedVideos;
