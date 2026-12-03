/**
 * Guards for any URL that ends up as an iframe `src` (or an href) and came out
 * of the database. React does not block `javascript:` in an iframe `src`, so a
 * stored value is only as safe as this check.
 *
 * The allow-list is exactly the set of hosts the app produces embed URLs for
 * (`parseVideoUrl` in videoEmbed.ts, the TikTok short links, and the
 * YouTube/Instagram embeds), matched on the exact hostname, never a suffix.
 */

export const EMBED_HOSTS: ReadonlySet<string> = new Set([
  "www.youtube.com",
  "www.youtube-nocookie.com",
  "www.tiktok.com",
  "vt.tiktok.com",
  "vm.tiktok.com",
  "www.instagram.com",
]);

/** The URL itself when it is https on an allowed embed host, otherwise null. */
export function safeEmbedUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (!EMBED_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  return trimmed;
}

/**
 * Any external https URL that is safe to place in an `<a href>`.
 * Rejects `javascript:`, `data:`, plain `http:`, protocol-relative URLs,
 * and credentials-in-URL tricks (`https://user:pass@host`).
 */
export function safeExternalHttpsUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  return trimmed;
}

/**
 * A learner-written route that is safe to link to inside the app: a single
 * leading slash, not `//host` or `/\host` (both are protocol-relative to a
 * browser), and no control characters or backslashes.
 */
export function safeInternalPath(route: string | null | undefined): string | null {
  if (typeof route !== "string") return null;
  if (!route.startsWith("/") || route.startsWith("//") || route.startsWith("/\\")) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(route)) return null;
  return route;
}
