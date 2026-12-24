import { describe, expect, it } from "vitest";
import { extractTikTokVideoId, getThumbnailCandidates, getTikTokEmbedUrl, parseVideoUrl } from "./videoEmbed";

describe("TikTok URL helpers", () => {
  it("normalizes full TikTok URL to player embed", () => {
    const url = "https://www.tiktok.com/@creator/video/7451234567890123456";
    expect(getTikTokEmbedUrl(url)).toBe("https://www.tiktok.com/player/v1/7451234567890123456");
  });

  it("extracts video ID from player URL", () => {
    const url = "https://www.tiktok.com/player/v1/7451234567890123456?autoplay=1";
    expect(extractTikTokVideoId(url)).toBe("7451234567890123456");
  });

  it("extracts video ID from item_id query params", () => {
    const url = "https://www.tiktok.com/share/video/?item_id=7451234567890123456";
    expect(extractTikTokVideoId(url)).toBe("7451234567890123456");
  });

  it("parses TikTok full URLs as player embed", () => {
    const parsed = parseVideoUrl("https://www.tiktok.com/@creator/video/7451234567890123456");
    expect(parsed).toEqual({
      platform: "tiktok",
      videoId: "7451234567890123456",
      embedUrl: "https://www.tiktok.com/player/v1/7451234567890123456",
    });
  });
});

describe("getThumbnailCandidates", () => {
  const ladder = ["maxresdefault", "sddefault", "hqdefault"].map((s) => `https://i.ytimg.com/vi/dQw4w9WgXcQ/${s}.jpg`);

  it("asks for a stored YouTube still at every size, sharpest first", () => {
    expect(getThumbnailCandidates("https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg")).toEqual(ladder);
  });

  it("derives a YouTube still for a row that never stored one", () => {
    expect(getThumbnailCandidates(null, { source_url: "https://www.youtube.com/watch?app=m&v=dQw4w9WgXcQ" })).toEqual(ladder);
    expect(getThumbnailCandidates("", { embed_url: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0" })).toEqual(ladder);
  });

  it("keeps a picture the admin chose first, with YouTube's behind it", () => {
    expect(getThumbnailCandidates("https://cdn.example/own.jpg", { source_url: "https://youtu.be/dQw4w9WgXcQ" })).toEqual([
      "https://cdn.example/own.jpg",
      ...ladder,
    ]);
  });

  it("has only the stored still for TikTok, and nothing when there is none", () => {
    expect(getThumbnailCandidates("https://p16.tiktokcdn.com/a.jpeg")).toEqual(["https://p16.tiktokcdn.com/a.jpeg"]);
    expect(getThumbnailCandidates(null, { source_url: "https://www.tiktok.com/@a/video/7123456789012345678" })).toEqual([]);
  });
});
