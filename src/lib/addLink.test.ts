import { describe, expect, it } from "vitest";
import { extractLink, isVideoPlatformUrl, planAddLink, sharedLinkFromParams } from "./addLink";

const TIKTOK = "https://www.tiktok.com/@someone/video/7301234567890123456";

describe("extractLink", () => {
  it("takes a bare link as it is", () => {
    expect(extractLink(`  ${TIKTOK}  `)).toBe(TIKTOK);
  });

  it("finds the link in the TikTok app's share text, without trailing punctuation", () => {
    expect(extractLink("Check this out! https://vt.tiktok.com/ZSabc123/.")).toBe("https://vt.tiktok.com/ZSabc123/");
  });

  it("adds the scheme to a link typed without one", () => {
    expect(extractLink("www.tiktok.com/@a/video/1")).toBe("https://www.tiktok.com/@a/video/1");
  });

  it("finds nothing in plain words", () => {
    expect(extractLink("hello there")).toBeNull();
    expect(extractLink("")).toBeNull();
  });
});

describe("isVideoPlatformUrl", () => {
  it("knows TikTok, its short links, YouTube and Instagram", () => {
    for (const url of [TIKTOK, "https://vt.tiktok.com/x/", "https://youtu.be/abcdefghijk", "https://m.youtube.com/watch?v=a", "https://www.instagram.com/reel/abc/"]) {
      expect(isVideoPlatformUrl(url), url).toBe(true);
    }
  });

  it("is not fooled by a host that only contains a platform name", () => {
    expect(isVideoPlatformUrl("https://eviltiktok.com/@a/video/1")).toBe(false);
    expect(isVideoPlatformUrl("https://evil.test/tiktok.com/@a/video/1")).toBe(false);
  });
});

describe("planAddLink", () => {
  it("sends an admin's TikTok link to the video pipeline", () => {
    expect(planAddLink(TIKTOK, true)).toEqual({ kind: "ingest-video", url: TIKTOK });
  });

  it("tells a learner a video link needs the team", () => {
    expect(planAddLink(TIKTOK, false)).toEqual({ kind: "video-needs-admin", url: TIKTOK });
  });

  it("opens Learn from X for an X post, for everyone", () => {
    const post = "https://x.com/someone/status/1234567890";
    expect(planAddLink(post, false)).toEqual({ kind: "learn-from-x", url: post });
  });

  it("refuses anything else", () => {
    expect(planAddLink("https://example.com/page", true)).toEqual({ kind: "reject" });
    expect(planAddLink("just words", true)).toEqual({ kind: "reject" });
  });
});

describe("sharedLinkFromParams", () => {
  it("takes the url field when the sharing app fills it", () => {
    expect(sharedLinkFromParams(new URLSearchParams({ url: TIKTOK, text: "caption" }))).toBe(TIKTOK);
  });

  it("finds the link inside TikTok's share text", () => {
    const params = new URLSearchParams({ text: "Check this out! https://vt.tiktok.com/ZSabc123/ #fyp" });
    expect(sharedLinkFromParams(params)).toBe("https://vt.tiktok.com/ZSabc123/");
  });

  it("returns null when the share held no link", () => {
    expect(sharedLinkFromParams(new URLSearchParams({ title: "hello", text: "just words" }))).toBeNull();
    expect(sharedLinkFromParams(new URLSearchParams())).toBeNull();
  });
});
