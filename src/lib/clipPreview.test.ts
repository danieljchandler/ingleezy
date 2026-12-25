import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { readClip, withClipPreview } from "./clipPreview";
import { onRequestGet } from "../../functions/discover/[videoId]";

const ID = "11111111-2222-4333-8444-555555555555";
const backend = { url: "https://db.test", key: "public" };
const clip = { title: 'Ordering "coffee" <fast>', title_arabic: "طلب القهوة", thumbnail_url: "https://img.test/a.jpg" };
// The real page: if its tags change shape, these fail with it.
const html = readFileSync("index.html", "utf8");
const answer = (body: unknown, ok = true) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: ok ? 200 : 500 }));
const content = (page: string, name: string) =>
  new DOMParser().parseFromString(page, "text/html").querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content");

describe("withClipPreview", () => {
  it("puts the clip's title, line and picture in the page, escaped", () => {
    const page = withClipPreview(html, clip, `https://app.test/discover/${ID}`);
    for (const name of ["og:title", "twitter:title"]) expect(content(page, name)).toBe(clip.title);
    for (const name of ["og:description", "twitter:description"]) expect(content(page, name)).toBe(clip.title_arabic);
    for (const name of ["og:image", "twitter:image"]) expect(content(page, name)).toBe(clip.thumbnail_url);
    expect(content(page, "og:url")).toBe(`https://app.test/discover/${ID}`);
    expect(content(page, "og:image:width")).toBeUndefined();
  });
  it("keeps the app's picture and text where the clip has none", () => {
    const page = withClipPreview(html, { title: "A", title_arabic: null, thumbnail_url: null }, "https://app.test/");
    for (const name of ["og:image", "og:image:width", "og:description"]) expect(content(page, name)).toBe(content(html, name));
  });
});

describe("readClip", () => {
  it("asks only for a published clip, and only for a real id", async () => {
    const get = answer([clip]);
    expect(await readClip(ID, backend, get)).toEqual(clip);
    expect(get.mock.calls[0][0]).toContain("published=eq.true");
    expect(await readClip("x&select=*", backend, get)).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });
  it("answers nothing for a missing clip or a failing database", async () => {
    expect(await readClip(ID, backend, answer([]))).toBeNull();
    expect(await readClip(ID, backend, answer({}, false))).toBeNull();
  });
});

describe("the clip page on Cloudflare", () => {
  const visit = (config: () => Promise<Response>) =>
    onRequestGet({
      request: new Request(`https://app.test/discover/${ID}?t=1`),
      params: { videoId: ID },
      env: { ASSETS: { fetch: config } },
      next: async () => new Response(html, { headers: { "content-type": "text/html; charset=utf-8", etag: "x", "x-frame": "kept" } }),
    });

  it("serves the clip's preview and keeps the page's headers", async () => {
    vi.stubGlobal("fetch", answer([clip]));
    const res = await visit(async () => new Response(JSON.stringify(backend)));
    expect(content(await res.text(), "og:title")).toBe(clip.title);
    expect(res.headers.get("x-frame")).toBe("kept");
    expect(res.headers.get("etag")).toBeNull();
    vi.unstubAllGlobals();
  });
  it("serves the plain page when anything goes wrong", async () => {
    const res = await visit(async () => { throw new Error("down"); });
    expect(await res.text()).toBe(html);
  });
});
