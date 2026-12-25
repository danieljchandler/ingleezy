import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDocumentDirection,
  chromeDir,
  isEnglishChrome,
  isInterfaceLanguage,
  loadInterfaceLanguage,
  saveInterfaceLanguage,
  subscribeInterfaceLanguage,
} from "./interfaceLanguage";

afterEach(() => {
  localStorage.clear();
  applyDocumentDirection("ar");
});

describe("interfaceLanguage", () => {
  it("defaults to Arabic and ignores junk in storage", () => {
    expect(loadInterfaceLanguage()).toBe("ar");
    localStorage.setItem("ingleezy:interface-language", "fr");
    expect(loadInterfaceLanguage()).toBe("ar");
  });

  it("saves, loads and notifies", () => {
    const cb = vi.fn();
    const off = subscribeInterfaceLanguage(cb);
    saveInterfaceLanguage("hybrid");
    expect(loadInterfaceLanguage()).toBe("hybrid");
    expect(cb).toHaveBeenCalledTimes(1);
    off();
  });

  it("knows which modes are English chrome", () => {
    expect(isInterfaceLanguage("en")).toBe(true);
    expect(isInterfaceLanguage(null)).toBe(false);
    expect([isEnglishChrome("ar"), isEnglishChrome("en"), isEnglishChrome("hybrid")]).toEqual([false, true, true]);
  });

  it("sets the page language and direction", () => {
    applyDocumentDirection("hybrid");
    expect(document.documentElement.dir).toBe("ltr");
    expect(document.documentElement.lang).toBe("en");
    applyDocumentDirection("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
  });

  it("gives the chrome's direction for the saved mode", () => {
    expect(chromeDir()).toBe("rtl");
    saveInterfaceLanguage("hybrid");
    expect(chromeDir()).toBe("ltr");
  });
});
