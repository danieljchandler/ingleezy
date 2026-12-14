import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction } from "./harness.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/**
 * `ingest-shared-video` — the Add page's one-tap "paste a TikTok link" for
 * admins, ported from Hikaya. Pinned here: only an admin gets through; a
 * short or decorated link becomes one canonical row; the same video added
 * twice opens the existing row instead of starting a second pipeline; and the
 * kickoff goes to the ENGLISH pipeline under the service-role key, since
 * there is no queue in this app to hand it to.
 */

const ADMIN = "00000000-0000-4000-8000-000000000001";
const TIKTOK_URL = "https://www.tiktok.com/@someone/video/7301234567890123456";

function upstreams(opts: { admin?: boolean; existing?: Record<string, unknown> | null } = {}, extra: Record<string, UpstreamHandler> = {}) {
  const admin = opts.admin ?? true;
  return {
    "/auth/v1/user": () => json({ id: ADMIN, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/user_roles": () => json(admin ? { role: "admin" } : null),
    "/rest/v1/discover_videos": (request: Request) =>
      request.method === "POST" ? json({ id: "dv-fixture-shared" }, 201) : json(opts.existing ?? null),
    "/rest/v1/content_import_logs": () => json(null, 201),
    "www.tiktok.com/oembed": () =>
      json({ title: "Ordering coffee in London", thumbnail_url: "https://p16-sign.tiktokcdn.test/still.jpg?x-expires=1" }),
    "p16-sign.tiktokcdn.test": () =>
      new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { "content-type": "image/jpeg" } }),
    "/storage/v1/object/flashcard-images": () => json({ Key: "flashcard-images/tiktok-thumbs/x.jpg" }),
    "/functions/v1/process-english-video": () => json({ success: true, lines: 3 }),
    ...extra,
  } as Record<string, UpstreamHandler>;
}

async function call(body: unknown, routes: Record<string, UpstreamHandler>, jwt?: string | null) {
  const fn = await loadFunction("ingest-shared-video", { upstreams: routes });
  try {
    const response = await fn.handler(jsonRequest("ingest-shared-video", body, { jwt }));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // The status assertion carries the failure.
    }
    return { status: response.status, body: parsed, requests: fn.calls };
  } finally {
    fn.restore();
  }
}

const inserts = (requests: { url: string; method: string }[]) =>
  requests.filter((c) => c.url.includes("/rest/v1/discover_videos") && c.method === "POST");

Deno.test("ingest-shared-video is closed to the signed-out and to non-admins", async () => {
  const anon = await call({ url: TIKTOK_URL }, upstreams(), null);
  assertEquals(anon.status, 401);

  const learner = await call({ url: TIKTOK_URL }, upstreams({ admin: false }));
  assertEquals(learner.status, 403);
  assertEquals(learner.body.error, "admin_only");
  assertEquals(inserts(learner.requests).length, 0);
});

Deno.test("ingest-shared-video creates the row and starts the English pipeline", async () => {
  const { status, body, requests } = await call({ url: `${TIKTOK_URL}?is_from_webapp=1&sender_device=pc` }, upstreams());

  assertEquals(status, 200);
  assertEquals(body.success, true);
  assertEquals(body.alreadyExists, false);
  assertEquals(body.videoId, "dv-fixture-shared");
  assertEquals(body.adminPath, "/admin/videos/dv-fixture-shared/edit");
  assertEquals(body.title, "Ordering coffee in London");

  const insert = inserts(requests)[0];
  assert(insert, "expected a discover_videos insert");
  const row = JSON.parse(insert.body ?? "{}") as Record<string, unknown>;
  assertEquals(row.platform, "tiktok");
  assertEquals(row.source_url, TIKTOK_URL);
  assertEquals(row.embed_url, "https://www.tiktok.com/player/v1/7301234567890123456");
  assertEquals(row.published, false);
  assertEquals(row.transcription_status, "pending");
  assertEquals(row.created_by, ADMIN);
  // Our own copy of the still, not TikTok's expiring signed one.
  assert(String(row.thumbnail_url).includes("/storage/v1/object/public/flashcard-images/tiktok-thumbs/"));

  const kickoff = requests.find((c) => c.url.includes("/functions/v1/process-english-video"));
  assert(kickoff, "expected a process-english-video kickoff");
  assertEquals(kickoff.headers["authorization"], "Bearer e2e-service-role-not-a-real-secret");
  assertEquals(JSON.parse(kickoff.body ?? "{}"), { videoId: "dv-fixture-shared" });
  assertEquals(requests.some((c) => c.url.includes("process-approved-video")), false);
});

Deno.test("ingest-shared-video opens the existing row for a video added before", async () => {
  const { status, body, requests } = await call(
    { url: TIKTOK_URL },
    upstreams({ existing: { id: "dv-existing", title: "Old", transcription_status: "completed" } }),
  );

  assertEquals(status, 200);
  assertEquals(body.alreadyExists, true);
  assertEquals(body.videoId, "dv-existing");
  assertEquals(body.adminPath, "/admin/videos/dv-existing/edit");
  assertEquals(inserts(requests).length, 0);
  assertEquals(requests.some((c) => c.url.includes("process-english-video")), false);
});

Deno.test("ingest-shared-video refuses links that are not a video it knows", async () => {
  for (
    const url of [
      "not a url",
      "https://eviltiktok.com/@a/video/7301234567890123456",
      "http://www.tiktok.com/@a/video/7301234567890123456",
      "https://www.tiktok.com/@someone",
    ]
  ) {
    const { status, requests } = await call({ url }, upstreams());
    assertEquals(status, 400, url);
    assertEquals(inserts(requests).length, 0, url);
  }
});

Deno.test("ingest-shared-video follows a vt.tiktok.com short link to the canonical video", async () => {
  // The share sheet in the TikTok app hands over the short form, never the
  // full URL, so this is the link an admin actually pastes.
  const { status, requests } = await call(
    { url: "https://vt.tiktok.com/ZSabc123/" },
    upstreams({}, {
      "vt.tiktok.com": () => new Response(null, { status: 301, headers: { location: `${TIKTOK_URL}?_r=1` } }),
      "www.tiktok.com/@someone/video": () => new Response("", { status: 200 }),
    }),
  );

  assertEquals(status, 200);
  const row = JSON.parse(inserts(requests)[0]?.body ?? "{}") as Record<string, unknown>;
  assertEquals(row.source_url, TIKTOK_URL);
});

Deno.test("ingest-shared-video follows a tiktok.com/t/ short link to the canonical video", async () => {
  // TikTok's "copy link" now gives www.tiktok.com/t/<code>, not vt.tiktok.com.
  // Without following it the link matched no video and the admin was refused.
  const { status, requests } = await call(
    { url: "https://www.tiktok.com/t/ZTabc123/" },
    upstreams({}, {
      "www.tiktok.com/t/": () => new Response(null, { status: 301, headers: { location: `${TIKTOK_URL}?_r=1` } }),
      "www.tiktok.com/@someone/video": () => new Response("", { status: 200 }),
    }),
  );

  assertEquals(status, 200);
  const row = JSON.parse(inserts(requests)[0]?.body ?? "{}") as Record<string, unknown>;
  assertEquals(row.source_url, TIKTOK_URL);
});
