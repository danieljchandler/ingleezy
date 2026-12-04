import { describe, expect, it } from "vitest";
import {
  ASK_MODES,
  LENS_CHIPS,
  hasArabicScript,
  lensQuery,
  modeForPath,
  modeForQuery,
} from "@/lib/askMode";

/**
 * The Ask page's modes. The direction is Ingleezy's, not the app it was ported
 * from: the learner speaks Arabic and is learning English, so Arabic in asks
 * how to say it in English, and English in asks what it means.
 */

describe("modeForQuery", () => {
  it("sends Arabic to How do I say", () => {
    expect(modeForQuery("تعبان مرة")).toBe("say");
  });

  it("sends English to Translate", () => {
    expect(modeForQuery("Long time no see!")).toBe("translate");
  });

  it("counts one Arabic letter in mixed text as Arabic in", () => {
    expect(modeForQuery("how do I say مرحبا")).toBe("say");
  });

  it("treats Arabic presentation forms as Arabic", () => {
    // U+FEFB, the lam-alef ligature, lives in Arabic Presentation Forms-B.
    expect(hasArabicScript("ﻻ")).toBe(true);
  });

  it("finds no Arabic in digits and punctuation", () => {
    expect(hasArabicScript("123 ?!")).toBe(false);
  });
});

describe("modeForPath", () => {
  it.each([
    ["/how-do-i-say", "say"],
    ["/translate", "translate"],
    ["/culture-guide", "culture"],
    ["/translate/saved", "saved"],
  ] as const)("presets %s to %s", (path, mode) => {
    expect(modeForPath(path)).toBe(mode);
  });

  it("presets nothing for /ask or an unknown address", () => {
    expect(modeForPath("/ask")).toBeNull();
    expect(modeForPath("/dialect-compare")).toBeNull();
  });
});

describe("the modes", () => {
  it("keeps every old address, once, and none of the Arabic-only ones", () => {
    const paths = ASK_MODES.map((m) => m.to);
    expect(paths).toEqual(["/how-do-i-say", "/translate", "/culture-guide", "/translate/saved"]);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).not.toContain("/dialect-compare");
    expect(paths).not.toContain("/bridge");
  });

  it("offers only the culture lens", () => {
    expect(LENS_CHIPS.map((c) => c.mode)).toEqual(["culture"]);
  });
});

describe("lensQuery", () => {
  it("wraps the question for the culture chat and keeps it under its cap", () => {
    const q = lensQuery("culture", "x".repeat(3000));
    expect(q.startsWith("هل يناسب أن أقول هذا هناك؟ ")).toBe(true);
    expect(q).toHaveLength(2000);
  });

  it("passes the question through unchanged for any other mode", () => {
    expect(lensQuery("say", "تعبان")).toBe("تعبان");
  });
});
