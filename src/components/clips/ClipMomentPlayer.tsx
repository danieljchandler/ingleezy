import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VideoThumbnail } from "@/components/discover/VideoThumbnail";
import { ClipSourcePlayer, type ClipSourcePlayerHandle } from "@/components/pronunciation/ClipSourcePlayer";
import { extractYouTubeId, type ShadowClip } from "@/hooks/useShadowQueue";
import { momentHref } from "@/lib/clipMoment";
import { cn } from "@/lib/utils";
import { resolveDiscoverVideoAudioUrl } from "@/lib/vocabularyAudioContext";
import type { ClipMoment, ClipVideo } from "@/lib/wordClips";

type PlayState = "idle" | "starting" | "playing" | "played" | "failed";

/**
 * A few seconds of a clip: seeks to the word, plays, and stops.
 *
 * YouTube plays in the page. Anything else is heard from the stored copy of
 * its sound under a still, since those embeds cannot be told where to stop.
 * Give it a `key` per moment: each one starts from its own first state.
 */
export function ClipMomentPlayer({ video, moment }: { video: ClipVideo; moment: ClipMoment }) {
  const player = useRef<ClipSourcePlayerHandle>(null);
  const [state, setState] = useState<PlayState>("idle");
  const youtubeId = video.platform === "youtube" ? extractYouTubeId(video.embed_url, video.source_url) : null;

  // undefined while it is being looked up, null when the clip has no sound stored.
  const [audioUrl, setAudioUrl] = useState<string | null | undefined>(undefined);
  const { id, embed_url, source_url } = video;
  useEffect(() => {
    if (youtubeId) return;
    let live = true;
    void resolveDiscoverVideoAudioUrl({
      id,
      embed_url: embed_url ?? undefined,
      source_url: source_url ?? undefined,
    }).then((url) => {
      if (live) setAudioUrl(url);
    });
    return () => {
      live = false;
    };
  }, [youtubeId, id, embed_url, source_url]);

  const clip = useMemo<ShadowClip>(
    () => ({
      id: `${moment.videoId}:${moment.startMs}`,
      source: youtubeId ? "youtube" : "audio",
      youtubeId: youtubeId ?? undefined,
      audioUrl: audioUrl ?? undefined,
      text: moment.english,
      startSec: moment.startMs / 1000,
      endSec: moment.endMs / 1000,
      dialect: "",
      locale: "en-US",
      sourceTitle: video.title,
    }),
    [moment, youtubeId, audioUrl, video.title],
  );

  const onEnded = useCallback(() => setState("played"), []);
  const onError = useCallback(() => setState("failed"), []);

  const looking = !youtubeId && audioUrl === undefined;
  const silent = !youtubeId && audioUrl === null;

  const toggle = async () => {
    if (state === "playing") {
      player.current?.pause();
      setState("played");
      return;
    }
    setState("starting");
    const started = await player.current?.play();
    setState((now) => (now !== "starting" ? now : started ? "playing" : "failed"));
  };

  const busy = state === "starting" || looking;
  const Icon = busy ? Loader2 : state === "playing" ? Pause : state === "played" ? RotateCcw : Play;

  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-[26px] bg-black">
        <div className="absolute inset-0">
          <VideoThumbnail src={video.thumbnail_url} sources={video} alt="" decorative loading="eager" className="object-contain" />
        </div>
        {(youtubeId || audioUrl) && (
          <ClipSourcePlayer
            ref={player}
            clip={clip}
            onEnded={onEnded}
            onError={onError}
            // The button below plays the seconds that matter; a tap on the video
            // would play all of it. When the browser refuses to start it for us,
            // the learner's own tap is what gets it going, so let that through.
            className={cn("relative [&_iframe]:h-full [&_iframe]:w-full", youtubeId && "h-full", state !== "failed" && "pointer-events-none")}
          />
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {!silent && (
          <Button onClick={() => void toggle()} disabled={busy}>
            <Icon className={cn("me-2 h-5 w-5", busy && "animate-spin")} aria-hidden />
            {state === "playing" ? "أوقف" : state === "played" ? "اسمعها مرة أخرى" : "شغّل اللحظة"}
          </Button>
        )}
        <Link
          to={momentHref(moment.videoId, moment.startMs)}
          className="flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          افتح المقطع كاملاً
        </Link>
      </div>
      {(silent || state === "failed") && (
        <p role="status" className="mt-1 text-sm leading-6 text-muted-foreground">
          {silent ? "صوت هذا المقطع غير متاح هنا. افتحه كاملاً لتسمعه." : "لم تبدأ اللحظة. حاول مرة أخرى أو افتح المقطع كاملاً."}
        </p>
      )}
    </div>
  );
}
