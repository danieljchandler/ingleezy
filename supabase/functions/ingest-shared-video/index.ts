// ingest-shared-video — one-step admin ingestion of a video link.
//
// The Add page's "Paste a link" row sends a TikTok (or YouTube / Instagram)
// link here, and this turns that single tap into the whole Discover pipeline:
//   1. resolve short links (vt./vm.tiktok.com, tiktok.com/t/) to the canonical video URL
//   2. fetch oEmbed metadata (title, thumbnail) when the platform offers it
//   3. keep our own copy of the thumbnail (TikTok's is signed and expires)
//   4. create the discover_videos row (unpublished, pending)
//   5. start process-english-video under the service-role key, in the
//      background, so the admin is not left waiting on a minutes-long
//      transcription. That pipeline downloads the audio via download-media,
//      transcribes it and marks the row completed or failed by itself.
//
// Ported from Hikaya's function of the same name. Two differences: Ingleezy's
// videos are English, so the pipeline is process-english-video rather than
// the Arabic one, and there is no processing queue here, so the pipeline is
// started directly.
//
// Admin-only: verify_jwt = true in config.toml gets a valid JWT to the door;
// the role check here decides whether it may pass.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { readBodyCapped, safeFetch } from "../_shared/safeFetch.ts";
import { isAdminUser, resolveUserId } from "../_shared/usageCap.ts";

declare const EdgeRuntime: { waitUntil?: (promise: Promise<unknown>) => void } | undefined;

const USER_AGENT = "Mozilla/5.0 (compatible; ingleezy/1.0)";
const MAX_THUMBNAIL_BYTES = 3 * 1024 * 1024;
const THUMBNAIL_BUCKET = "flashcard-images";

/** The scaffold dialect the English pipeline translates into. */
const DIALECTS = ["Gulf", "Egyptian", "Yemeni"];

interface ParsedVideo {
  platform: "tiktok" | "youtube" | "instagram";
  videoId: string;
  embedUrl: string;
  canonicalUrl: string;
}

/**
 * Escape the LIKE metacharacters in a literal before it is interpolated into
 * an ilike pattern. Backslash is Postgres's default LIKE escape character.
 */
function escapeLikePattern(literal: string): string {
  return literal.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function json(status: number, body: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

// Server-side twin of src/lib/videoEmbed.ts's parseVideoUrl (that one touches
// window.location, so it can't be imported into Deno).
function parseVideoUrl(url: string): ParsedVideo | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/\.+$/, "");
  const path = u.pathname;
  const is = (...hosts: string[]) => hosts.includes(host);

  if (is("tiktok.com", "www.tiktok.com", "m.tiktok.com")) {
    const user = path.match(/^\/@([A-Za-z0-9_.-]+)\/video\/(\d+)\/?$/);
    if (user) {
      return {
        platform: "tiktok",
        videoId: user[2],
        embedUrl: `https://www.tiktok.com/player/v1/${user[2]}`,
        canonicalUrl: `https://www.tiktok.com/@${user[1]}/video/${user[2]}`,
      };
    }
    const bare = path.match(/^\/(?:video|embed\/v2|player\/v1|v)\/(\d{8,})\/?$/);
    if (bare) {
      return {
        platform: "tiktok",
        videoId: bare[1],
        embedUrl: `https://www.tiktok.com/player/v1/${bare[1]}`,
        canonicalUrl: `https://www.tiktok.com/video/${bare[1]}`,
      };
    }
    return null;
  }

  let ytId: string | null = null;
  if (is("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com")) {
    if (path === "/watch") ytId = u.searchParams.get("v");
    else ytId = path.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
  } else if (is("youtu.be")) {
    ytId = path.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
  }
  if (ytId && /^[A-Za-z0-9_-]{11}$/.test(ytId)) {
    return {
      platform: "youtube",
      videoId: ytId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1`,
      canonicalUrl: `https://www.youtube.com/watch?v=${ytId}`,
    };
  }

  if (is("instagram.com", "www.instagram.com")) {
    const ig = path.match(/^\/(?:reel|p)\/([A-Za-z0-9_-]+)\/?/);
    if (ig) {
      return {
        platform: "instagram",
        videoId: ig[1],
        embedUrl: `https://www.instagram.com/p/${ig[1]}/embed`,
        canonicalUrl: `https://www.instagram.com/reel/${ig[1]}/`,
      };
    }
  }

  return null;
}

/**
 * A TikTok short link: vt./vm.tiktok.com/<code>, or the newer
 * www.tiktok.com/t/<code> form the app's "copy link" now hands out.
 */
function isShortTikTokUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (/^(?:vt|vm)\.tiktok\.com$/.test(host)) return true;
    return /^(?:www\.|m\.)?tiktok\.com$/.test(host) && /^\/t\/[A-Za-z0-9_-]+\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** Follow a TikTok short link to the canonical video URL. */
async function resolveShortLink(url: string): Promise<string> {
  for (const method of ["HEAD", "GET"]) {
    try {
      const { response, finalUrl } = await safeFetch(url, {
        method,
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(10_000),
      });
      response.body?.cancel().catch(() => {});
      if (finalUrl && finalUrl !== url) return finalUrl;
    } catch {
      // Some hosts reject HEAD; the GET below is the retry.
    }
  }
  return url;
}

interface OembedMeta {
  title: string | null;
  thumbnailUrl: string | null;
}

async function fetchOembed(parsed: ParsedVideo): Promise<OembedMeta> {
  const endpoint = parsed.platform === "tiktok"
    ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}`
    : parsed.platform === "youtube"
    ? `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&format=json`
    : null; // Instagram oEmbed needs an app token — skip.
  const empty = { title: null, thumbnailUrl: null };
  if (!endpoint) return empty;

  try {
    const resp = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return empty;
    const data = await resp.json();
    return {
      title: typeof data.title === "string" && data.title.trim() ? data.title.trim().slice(0, 200) : null,
      thumbnailUrl: typeof data.thumbnail_url === "string" ? data.thumbnail_url : null,
    };
  } catch {
    return empty;
  }
}

/**
 * TikTok's oEmbed hands back a *signed* still that expires in about two days,
 * so a row that stored it verbatim went blank soon after it was added. Copy it
 * into our own bucket while the signature is good. YouTube's still is
 * permanent, so it passes through untouched. Best-effort: on any failure the
 * original URL is kept.
 */
async function durableThumbnail(sb: SupabaseClient, parsed: ParsedVideo, url: string | null): Promise<string | null> {
  if (!url) return parsed.platform === "youtube" ? `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg` : null;
  if (parsed.platform === "youtube") return url;
  try {
    const { response } = await safeFetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return url;
    const bytes = await readBodyCapped(response, MAX_THUMBNAIL_BYTES);
    const type = response.headers.get("content-type")?.split(";")[0] || "image/jpeg";
    if (!type.startsWith("image/") || bytes.byteLength === 0) return url;
    const path = `tiktok-thumbs/${parsed.platform}-${parsed.videoId}.jpg`;
    const { error } = await sb.storage
      .from(THUMBNAIL_BUCKET)
      .upload(path, new Blob([bytes as BlobPart], { type }), { contentType: type, upsert: true });
    if (error) return url;
    return sb.storage.from(THUMBNAIL_BUCKET).getPublicUrl(path).data?.publicUrl ?? url;
  } catch {
    return url;
  }
}

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  try {
    const userId = await resolveUserId(req);
    if (!userId) {
      return json(401, { error: "auth_required", message: "Please sign in." }, cors);
    }
    if (!(await isAdminUser(userId))) {
      return json(403, { error: "admin_only", message: "Adding videos from a link is admin-only." }, cors);
    }

    const body = await req.json().catch(() => ({}));
    const rawUrl = typeof body?.url === "string" ? body.url.trim() : "";
    const dialect = DIALECTS.includes(body?.dialect) ? body.dialect : "Gulf";
    if (!/^https?:\/\//i.test(rawUrl)) {
      return json(400, { error: "invalid_url", message: "Provide an http(s) video URL." }, cors);
    }

    const resolvedUrl = isShortTikTokUrl(rawUrl) ? await resolveShortLink(rawUrl) : rawUrl;
    const parsed = parseVideoUrl(resolvedUrl);
    if (!parsed) {
      return json(400, {
        error: "unsupported_url",
        message: "Couldn't recognise a TikTok, YouTube, or Instagram video in that link.",
      }, cors);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const sb = createClient(supabaseUrl, serviceRole, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Dedup: the same video added twice should open the existing row, not fork
    // a second pipeline run. Match by video id (source_url formats vary). The
    // id is escaped first: YouTube ids legally contain "_", which LIKE reads
    // as "any single character".
    const { data: existing } = await sb
      .from("discover_videos")
      .select("id, title, transcription_status")
      .eq("platform", parsed.platform)
      .ilike("source_url", `%${escapeLikePattern(parsed.videoId)}%`)
      .limit(1)
      .maybeSingle();
    if (existing) {
      return json(200, {
        success: true,
        alreadyExists: true,
        videoId: existing.id,
        title: existing.title,
        transcriptionStatus: existing.transcription_status,
        adminPath: `/admin/videos/${existing.id}/edit`,
      }, cors);
    }

    const meta = await fetchOembed(parsed);
    const thumbnail = await durableThumbnail(sb, parsed, meta.thumbnailUrl);
    const platformName = parsed.platform === "tiktok" ? "TikTok" : parsed.platform === "youtube" ? "YouTube" : "Instagram";
    const title = meta.title ?? `${platformName} ${parsed.videoId}`;

    const { data: inserted, error: insertErr } = await sb
      .from("discover_videos")
      .insert({
        title,
        source_url: parsed.canonicalUrl,
        platform: parsed.platform,
        embed_url: parsed.embedUrl,
        thumbnail_url: thumbnail,
        dialect,
        difficulty: "Intermediate",
        published: false,
        created_by: userId,
        transcription_status: "pending",
        is_meme: false,
      })
      .select("id")
      .single();
    if (insertErr || !inserted) {
      return json(500, { error: "insert_failed", detail: insertErr?.message }, cors);
    }
    const videoId = inserted.id as string;

    // Fire-and-forget import log, same as the Transcribe URL flow.
    sb.from("content_import_logs")
      .insert({ user_id: userId, url: rawUrl, platform: parsed.platform })
      .then(({ error }) => {
        if (error) console.warn("[ingest-shared-video] import log failed:", error.message);
      });

    // The pipeline downloads, transcribes and scaffolds, which takes minutes,
    // and marks the row completed or failed itself. Run it in the background
    // so the admin gets an answer now; the admin video page polls the status.
    const kickoff = (async () => {
      try {
        const resp = await fetch(`${supabaseUrl}/functions/v1/process-english-video`, {
          method: "POST",
          headers: { Authorization: `Bearer ${serviceRole}`, "Content-Type": "application/json" },
          body: JSON.stringify({ videoId }),
        });
        if (!resp.ok) {
          const detail = await resp.text().catch(() => "");
          console.error(`[ingest-shared-video] pipeline ${resp.status}: ${detail.slice(0, 300)}`);
        } else {
          resp.body?.cancel().catch(() => {});
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[ingest-shared-video] pipeline start failed:", msg);
        await sb.from("discover_videos").update({
          transcription_status: "failed",
          transcription_error: `Failed to start processing: ${msg}`.slice(0, 400),
        }).eq("id", videoId);
      }
    })();
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
      EdgeRuntime.waitUntil(kickoff);
    } else {
      await kickoff;
    }

    return json(200, {
      success: true,
      alreadyExists: false,
      videoId,
      title,
      platform: parsed.platform,
      adminPath: `/admin/videos/${videoId}/edit`,
    }, cors);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[ingest-shared-video] error", msg);
    return json(500, { error: "server_error", detail: msg.slice(0, 400) }, cors);
  }
});
