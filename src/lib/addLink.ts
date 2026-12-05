/**
 * What the Add page does with a pasted link, decided without a network call.
 *
 * Ported from Hikaya's shareRouting.ts (the link half of it). A TikTok,
 * YouTube or Instagram link is a video: an admin sends it to the
 * ingest-shared-video function, which creates the Discover row and starts the
 * English pipeline in one step. A learner cannot add videos, so they are told
 * so rather than left with a button that does nothing. An X post opens Learn
 * from X. Anything else is refused beside the field.
 *
 * Pure module: no React, no supabase, so the table is unit-testable.
 */

export type AddLinkPlan =
  | { kind: "ingest-video"; url: string }
  | { kind: "video-needs-admin"; url: string }
  | { kind: "learn-from-x"; url: string }
  | { kind: "reject" };

const X_STATUS_RE = /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/[^/]+\/status\/\d+/i;

const VIDEO_PLATFORM_HOSTS = ["tiktok.com", "youtube.com", "youtu.be", "instagram.com"];

/** Exact host or a true subdomain: "eviltiktok.com" is neither. */
export function isVideoPlatformUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return VIDEO_PLATFORM_HOSTS.some((d) => hostname === d || hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

/**
 * The link in what was pasted. The TikTok app's "copy link" gives a bare URL,
 * but its share text ("Check this out! https://vt.tiktok.com/xyz/") and a link
 * typed without its scheme ("www.tiktok.com/@a/video/1") both turn up too.
 */
export function extractLink(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const inText = text.match(/https?:\/\/\S+/i);
  if (inText) return inText[0].replace(/[)\],.;!?]+$/, "");
  // No scheme: accept it only when the whole input is one host-looking token.
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return `https://${text}`;
  return null;
}

export function planAddLink(input: string, isAdmin: boolean): AddLinkPlan {
  const url = extractLink(input);
  if (!url) return { kind: "reject" };
  if (X_STATUS_RE.test(url)) return { kind: "learn-from-x", url };
  if (isVideoPlatformUrl(url)) {
    return isAdmin ? { kind: "ingest-video", url } : { kind: "video-needs-admin", url };
  }
  return { kind: "reject" };
}
