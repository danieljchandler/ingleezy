/**
 * What a shared clip link looks like in WhatsApp and elsewhere.
 *
 * The apps that draw link previews read the page's HTML and run no script, so
 * every clip looked like the home page. Cloudflare runs this for /discover/:id
 * (functions/discover/[videoId].ts) and writes the clip's own title and picture
 * into the page before it leaves. No imports: it is not part of the app bundle.
 */
export interface ClipPreview {
  title: string;
  title_arabic: string | null;
  thumbnail_url: string | null;
}

export interface PreviewBackend {
  url: string;
  key: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const escapeAttribute = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The published clip, read as a signed-out visitor. Null whenever there is any doubt. */
export async function readClip(id: string, backend: PreviewBackend, get: typeof fetch = fetch): Promise<ClipPreview | null> {
  if (!UUID.test(id)) return null;
  const query = `id=eq.${id}&published=eq.true&select=title,title_arabic,thumbnail_url&limit=1`;
  const res = await get(`${backend.url}/rest/v1/discover_videos?${query}`, {
    headers: { apikey: backend.key },
    // A slow database must not hold the page back.
    signal: AbortSignal.timeout(1500),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as ClipPreview[];
  return rows[0]?.title ? rows[0] : null;
}

/** The page with the clip's title and picture in its preview tags. */
export function withClipPreview(html: string, clip: ClipPreview, pageUrl: string): string {
  const picture = clip.thumbnail_url?.startsWith("https://") ? clip.thumbnail_url : null;
  const values: Record<string, string> = {
    "og:title": clip.title,
    "twitter:title": clip.title,
    "og:image:alt": clip.title,
    ...(clip.title_arabic && { "og:description": clip.title_arabic, "twitter:description": clip.title_arabic }),
    ...(picture && { "og:image": picture, "twitter:image": picture }),
  };
  let out = html;
  for (const [name, value] of Object.entries(values)) {
    const tag = new RegExp(`(<meta (?:property|name)="${name}" content=")[^"]*(")`);
    out = out.replace(tag, (_all, before: string, after: string) => before + escapeAttribute(value) + after);
  }
  // The size on the page is the default picture's, not this one's.
  if (picture) out = out.replace(/\s*<meta property="og:image:(?:width|height)"[^>]*>/g, "");
  return out.replace("</head>", `  <meta property="og:url" content="${escapeAttribute(pageUrl)}" />\n  </head>`);
}
