import { describe, expect, it } from "vitest";
import { isAskAiFabHiddenRoute, isAssistantOffRoute } from "./assistantRoutes";

describe("where the assistant is off", () => {
  it("is off on forms, print layouts and the pages that are tutor chats themselves", () => {
    for (const path of ["/auth", "/reset-password", "/admin/videos", "/print/worksheet", "/debrief/v1", "/recap"]) {
      expect(isAssistantOffRoute(path), path).toBe(true);
    }
  });

  it("matches a prefix only at a path boundary", () => {
    expect(isAssistantOffRoute("/authors")).toBe(false);
    expect(isAssistantOffRoute("/")).toBe(false);
  });
});

describe("where only the floating button steps aside", () => {
  it("hides it over ratings, answers and composers, with the assistant still on", () => {
    for (const path of ["/review", "/review/my-words", "/ask", "/discover/v1", "/placement/c-test"]) {
      expect(isAskAiFabHiddenRoute(path), path).toBe(true);
      expect(isAssistantOffRoute(path), path).toBe(false);
    }
  });

  it("keeps it on ordinary pages", () => {
    for (const path of ["/discover", "/library", "/my-words", "/set-phrases"]) {
      expect(isAskAiFabHiddenRoute(path), path).toBe(false);
    }
  });
});
