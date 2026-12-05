import { describe, expect, it } from "vitest";
import { createTranslator, hasArabic, normalizeKey } from "./translate";

const t = createTranslator({
  "حفظ": "Save",
  "اليوم": "Today",
  "أيام": "days",
  "كلماتي": "My Words",
  "أنجزت {0} من {1} مهام": "Done {0} of {1} tasks",
  "تابع {0}: {1}": "Continue {0}: {1}",
  "القصة": "Story",
  "قمر": null,
});

describe("createTranslator", () => {
  it("looks up exact chrome, ignoring extra whitespace but keeping the run's padding", () => {
    expect(t.translate("حفظ")).toBe("Save");
    expect(t.translate("  حفظ\n ")).toBe("  Save\n ");
    expect(t.translate("اليوم   ")).toBe("Today   ");
  });

  it("fills templates and carries the captured values over", () => {
    expect(t.translate("أنجزت 3 من 5 مهام")).toBe("Done 3 of 5 tasks");
  });

  it("translates a captured value that is itself chrome", () => {
    expect(t.translate("تابع القصة: The Fox")).toBe("Continue Story: The Fox");
  });

  it("handles a count in front of a dictionary word", () => {
    expect(t.translate("12 أيام")).toBe("12 days");
  });

  it("splits compound labels on the usual separators", () => {
    expect(t.translate("كلماتي — Ingleezy")).toBe("My Words — Ingleezy");
    expect(t.translate("اليوم · كلماتي")).toBe("Today · My Words");
  });

  it("leaves null entries, unknown Arabic and non-Arabic text alone", () => {
    expect(t.translate("قمر")).toBeNull();
    expect(t.translate("كلام غير معروف")).toBeNull();
    expect(t.translate("hello")).toBeNull();
  });
});

describe("helpers", () => {
  it("detects Arabic and normalises keys", () => {
    expect(hasArabic("abc")).toBe(false);
    expect(hasArabic("abc ع")).toBe(true);
    expect(normalizeKey("  a \n  b ")).toBe("a b");
  });
});
