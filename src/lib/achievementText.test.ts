import { afterEach, describe, expect, it } from "vitest";
import { saveInterfaceLanguage } from "@/lib/interfaceLanguage";
import { achievementGoal, achievementName } from "./achievementText";

afterEach(() => saveInterfaceLanguage("ar"));

describe("achievementText", () => {
  it("names a badge in the interface's language, or in the one it has", () => {
    const badge = { name: "First steps", name_arabic: "الخطوات الأولى" };
    expect(achievementName(badge)).toBe("الخطوات الأولى");
    expect(achievementName({ name: "First steps", name_arabic: "" })).toBe("First steps");
    expect(achievementName(null)).toBe("وسام");
    saveInterfaceLanguage("en");
    expect(achievementName(badge)).toBe("First steps");
  });

  it("says what earned it from the rule", () => {
    expect(achievementGoal({ requirement_type: "streak_days", requirement_value: 7 })).toBe("7 أيام متتالية");
    expect(achievementGoal({ requirement_type: "words_learned", requirement_value: 100 })).toBe("100 كلمة تعلّمتها");
    expect(achievementGoal({ requirement_type: "something_new", requirement_value: 3 })).toBeNull();
    expect(achievementGoal({ requirement_type: "streak_days", requirement_value: null })).toBeNull();
  });
});
