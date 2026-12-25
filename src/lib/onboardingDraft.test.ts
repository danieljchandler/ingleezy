import { afterEach, describe, expect, it } from "vitest";
import { clearOnboardingDraft, levelFromCefr, readOnboardingDraft, saveOnboardingDraft } from "./onboardingDraft";

afterEach(() => sessionStorage.clear());

describe("onboardingDraft", () => {
  it("adds to what was answered before", () => {
    saveOnboardingDraft({ dialect: "Yemeni", step: "level" });
    saveOnboardingDraft({ level: "advanced", step: "purpose" });
    expect(readOnboardingDraft()).toEqual({ dialect: "Yemeni", level: "advanced", step: "purpose" });
  });

  it("is nothing once cleared, or when what is stored cannot be read", () => {
    saveOnboardingDraft({ step: "goal" });
    clearOnboardingDraft();
    expect(readOnboardingDraft()).toBeNull();
    sessionStorage.setItem("ingleezy_onboarding_draft", "{broken");
    expect(readOnboardingDraft()).toBeNull();
  });

  it("reads a test result as one of the levels the learner could have picked", () => {
    expect(["A1", "A2", "B1", "B2", "C2"].map(levelFromCefr)).toEqual([
      "beginner",
      "elementary",
      "intermediate",
      "advanced",
      "advanced",
    ]);
  });
});
