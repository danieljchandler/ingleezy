/**
 * Extract video ID and platform from various URL formats
 */
export function parseVideoUrl(url: string): { platform: string; videoId: string; embedUrl: string } | null {
  // YouTube
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch) {
    return {
      platform: "youtube",
      videoId: ytMatch[1],
      // Use youtube-nocookie.com to avoid sign-in / consent prompts in embeds
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1&origin=${window.location.origin}`,
    };
  }

  // TikTok (full URL with video ID)
  const ttMatch = url.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/);
  if (ttMatch) {
    return {
      platform: "tiktok",
      videoId: ttMatch[1],
      embedUrl: `https://www.tiktok.com/player/v1/${ttMatch[1]}`,
    };
  }

  // TikTok short URL (vt.tiktok.com or vm.tiktok.com) — can't extract ID, use URL directly
  if (/(?:vt|vm)\.tiktok\.com\//.test(url)) {
    return {
      platform: "tiktok",
      videoId: "",
      embedUrl: url,
    };
  }

  // Instagram Reel
  const igMatch = url.match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/);
  if (igMatch) {
    return {
      platform: "instagram",
      videoId: igMatch[1],
      embedUrl: `https://www.instagram.com/p/${igMatch[1]}/embed`,
    };
  }

  return null;
}


export function extractTikTokVideoId(value: string): string | null {
  if (!value) return null;

  const match = value.match(/(?:video\/|embed\/v2\/|player\/v1\/|\/v\/|item_id=)(\d{8,})/);
  return match?.[1] ?? null;
}

/**
 * Normalize any TikTok URL to a valid embeddable URL when possible.
 */
export function getTikTokEmbedUrl(url: string): string | null {
  if (!url) return null;

  const fromPathId = extractTikTokVideoId(url);
  if (fromPathId) {
    return `https://www.tiktok.com/player/v1/${fromPathId}`;
  }

  try {
    const parsed = new URL(url);
    const byQuery = parsed.searchParams.get("video_id");
    if (byQuery && /^\d{8,}$/.test(byQuery)) {
      return `https://www.tiktok.com/player/v1/${byQuery}`;
    }
  } catch {
    // Ignore invalid URL shapes; regex fallback above already attempted.
  }

  return null;
}

/**
 * Get YouTube thumbnail URL
 */
export function getYouTubeThumbnail(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

/** The stills YouTube may have, sharpest first. Only `hqdefault` always exists, letterboxed into 4:3. */
const YOUTUBE_STILLS = ["maxresdefault", "sddefault", "hqdefault"] as const;

/** YouTube sometimes answers a missing still with a 120px-wide grey card and a 200. */
export const YOUTUBE_PLACEHOLDER_WIDTH = 120;

/** The video id in a YouTube watch, embed, shorts, short-link or still URL. */
function youTubeIdOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|vi\/)|youtu\.be\/|ytimg\.com\/vi(?:_webp)?\/)([a-zA-Z0-9_-]{11})(?![a-zA-Z0-9_-])/,
  );
  return match?.[1] ?? null;
}

/**
 * The stills to try for a video, best first.
 *
 * A stored picture that is not YouTube's own comes first. After it, a YouTube
 * still is a pure function of the video id, so a row whose `thumbnail_url` is
 * empty, small or dead still has a picture. TikTok and Instagram stills are
 * signed addresses that expire and cannot be guessed: for them it is the
 * stored one or nothing.
 */
export function getThumbnailCandidates(
  url: string | null | undefined,
  sources?: { source_url?: string | null; embed_url?: string | null } | null,
): string[] {
  const storedId = youTubeIdOf(url);
  const id = storedId ?? youTubeIdOf(sources?.source_url) ?? youTubeIdOf(sources?.embed_url);
  const ladder = id ? YOUTUBE_STILLS.map((size) => `https://i.ytimg.com/vi/${id}/${size}.jpg`) : [];
  return url && !storedId ? [url, ...ladder] : ladder;
}

/**
 * Format seconds to mm:ss
 */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
