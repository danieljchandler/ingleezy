import { afterEach, describe, expect, it } from "vitest";
import { saveInterfaceLanguage } from "@/lib/interfaceLanguage";
import { dayMonthText, fullDayText, monthYearText, weekdayShort, weekdayText } from "./dayText";

afterEach(() => saveInterfaceLanguage("ar"));

describe("dayText", () => {
  it("reads a day key as that local day, in Arabic with Latin digits", () => {
    expect(weekdayText("2026-12-24")).toBe("الخميس");
    expect(weekdayShort("2026-12-24")).toBe("خميس");
    expect(dayMonthText("2026-12-24")).toBe("24 ديسمبر");
    expect(fullDayText("2026-12-24")).toContain("الخميس");
    expect(monthYearText("2024-03-15T00:00:00Z")).toBe("مارس 2024");
  });

  it("follows the interface into English", () => {
    saveInterfaceLanguage("en");
    expect(weekdayText("2026-12-24")).toBe("Thursday");
    expect(weekdayShort("2026-12-24")).toBe("Thu");
    expect(dayMonthText("2026-12-24")).toBe("24 December");
  });
});
