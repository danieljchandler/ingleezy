import { describe, expect, it } from "vitest";
import { safeEmbedUrl, safeExternalHttpsUrl, safeInternalPath } from "./safeEmbedUrl";

describe("safeEmbedUrl", () => {
  it("passes the embeds the app produces", () => {
    for (const ok of [
      "https://www.youtube-nocookie.com/embed/abc123?enablejsapi=1&origin=https://x.test",
      "https://www.youtube.com/embed/abc123",
      "https://www.tiktok.com/player/v1/7234567890123456789?autoplay=1",
      "https://vm.tiktok.com/ZMabc/",
      "https://vt.tiktok.com/ZSabc/",
      "https://www.instagram.com/p/Cabc_1/embed",
    ]) {
      expect(safeEmbedUrl(ok), ok).toBe(ok);
    }
  });

  it("refuses script, data and plain-http URLs", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " javascript:alert(document.cookie)",
      "data:text/html,<script>alert(1)</script>",
      "http://www.youtube.com/embed/abc",
      "//www.youtube.com/embed/abc",
      "vbscript:x",
      "blob:https://www.youtube.com/x",
    ]) {
      expect(safeEmbedUrl(bad), bad).toBeNull();
    }
  });

  it("refuses lookalike hosts and credentials tricks", () => {
    for (const bad of [
      "https://youtube.com.evil.com/embed/x",
      "https://www.youtube.com.evil.com/embed/x",
      "https://evil.com/www.youtube.com",
      "https://www.youtube.com@evil.com/embed/x",
      "https://evil.com@www.youtube.com/embed/x",
      "https://notwww.tiktok.com/x",
      "https://tiktok.com.evil.test/player/v1/1",
      "https://youtube.com/embed/x",
    ]) {
      expect(safeEmbedUrl(bad), bad).toBeNull();
    }
  });

  it("refuses empty and non-string input", () => {
    for (const bad of ["", "   ", "not a url", null, undefined, 3 as unknown as string]) {
      expect(safeEmbedUrl(bad)).toBeNull();
    }
  });
});

describe("safeInternalPath", () => {
  it("keeps in-app paths", () => {
    expect(safeInternalPath("/discover/abc?x=1#y")).toBe("/discover/abc?x=1#y");
    expect(safeInternalPath("/")).toBe("/");
  });

  it("drops anything that could leave the app", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "evil.com/x", "", "/a\nb", "/a\\b"]) {
      expect(safeInternalPath(bad), bad).toBeNull();
    }
    expect(safeInternalPath(null)).toBeNull();
    expect(safeInternalPath(undefined)).toBeNull();
  });
});

describe("safeExternalHttpsUrl", () => {
  it("allows https external links including TikTok profile/video URLs", () => {
    for (const ok of [
      "https://www.tiktok.com/@creator/video/7234567890123456789",
      "https://tiktok.com/@creator",
      "https://vt.tiktok.com/ZSabc/",
    ]) {
      expect(safeExternalHttpsUrl(ok), ok).toBe(ok);
    }
  });

  it("rejects javascript:, data:, http:, credentials, and non-URLs", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(document.cookie)",
      "data:text/html,<script>alert(1)</script>",
      "http://www.tiktok.com/@creator/video/123",
      "//www.tiktok.com/@creator/video/123",
      "https://user:pass@www.tiktok.com/@creator",
      "",
      "   ",
      null,
      undefined,
    ]) {
      expect(safeExternalHttpsUrl(bad), String(bad)).toBeNull();
    }
  });
});
