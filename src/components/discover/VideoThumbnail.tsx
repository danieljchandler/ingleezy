import { useMemo, useState, type ReactNode, type SyntheticEvent } from "react";
import { cn } from "@/lib/utils";
import { getThumbnailCandidates, YOUTUBE_PLACEHOLDER_WIDTH } from "@/lib/videoEmbed";

interface VideoThumbnailProps {
  /** Whatever is stored on the row; upgraded to the best size available. */
  src: string | null | undefined;
  /**
   * The row's own URLs. A YouTube still can be derived from these, so passing
   * them is what puts a picture on a row that never had a `thumbnail_url`.
   */
  sources?: { source_url?: string | null; embed_url?: string | null } | null;
  alt: string;
  className?: string;
  /** Shown when there is no thumbnail, or when every size failed to load. */
  fallback?: ReactNode;
  loading?: "lazy" | "eager";
  /** Hides the image from assistive tech, for decorative stills behind text. */
  decorative?: boolean;
}

/**
 * A video still, at the largest size the video has, and never a broken image.
 *
 * `getThumbnailCandidates` lists the addresses worth trying; this walks down
 * them as they fail and shows `fallback` once none is left. TikTok stills are
 * signed and expire, which is what used to leave torn picture icons on cards.
 */
export function VideoThumbnail({
  src,
  sources,
  alt,
  className,
  fallback = null,
  loading = "lazy",
  decorative = false,
}: VideoThumbnailProps) {
  // Pulled apart before the memo: callers pass the video row itself, whose
  // identity changes on every refetch, while the two URLs on it do not.
  const sourceUrl = sources?.source_url;
  const embedUrl = sources?.embed_url;
  const candidates = useMemo(
    () => getThumbnailCandidates(src, { source_url: sourceUrl, embed_url: embedUrl }),
    [src, sourceUrl, embedUrl],
  );

  // The list is stored with the position in it, so a card reused for another
  // video starts over instead of inheriting the last one's position.
  const [ladder, setLadder] = useState({ candidates, attempt: 0 });
  if (ladder.candidates !== candidates) setLadder({ candidates, attempt: 0 });

  const attempt = ladder.candidates === candidates ? ladder.attempt : 0;
  const current = candidates[attempt];
  if (!current) return <>{fallback}</>;

  const stepDown = () => setLadder((prev) => ({ ...prev, attempt: prev.attempt + 1 }));

  /** Catch the grey placeholder, which loads "successfully" at 120x90. */
  const checkForPlaceholder = (event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth } = event.currentTarget;
    if (naturalWidth > 0 && naturalWidth <= YOUTUBE_PLACEHOLDER_WIDTH && attempt < candidates.length - 1) {
      stepDown();
    }
  };

  return (
    <img
      // The size being tried is part of the identity: without it React keeps
      // the failed <img>, and its error state, when only `src` changes.
      key={current}
      src={current}
      alt={decorative ? "" : alt}
      aria-hidden={decorative || undefined}
      loading={loading}
      decoding="async"
      className={cn("w-full h-full object-cover", className)}
      onError={stepDown}
      onLoad={checkForPlaceholder}
    />
  );
}
