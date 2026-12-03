import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getThemePreference, initTheme, migrateThemeDefault, resolvedTheme, setThemePreference } from "./theme";
import { runBrandMigration } from "./brandMigration";

/**
 * Dark mode is three states, not two: an explicit choice survives everything,
 * and "system" follows the OS live. Nothing stored means dark, the brand's
 * default theme since the 2026-12-03 rebrand. The failure this guards against is the
 * classic one — a `.dark` token block that nothing ever applies, which is
 * exactly what this app shipped with until the brand pass.
 */

let systemDark = false;
let mediaListeners: Array<() => void> = [];

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  systemDark = false;
  mediaListeners = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("dark") ? systemDark : false,
    addEventListener: (_: string, fn: () => void) => mediaListeners.push(fn),
    removeEventListener: (_: string, fn: () => void) => {
      mediaListeners = mediaListeners.filter((l) => l !== fn);
    },
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
});

describe("theme preference", () => {
  it("defaults to dark when nothing is stored, whatever the OS says", () => {
    expect(getThemePreference()).toBe("dark");
    systemDark = false;
    initTheme();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("applies the system preference on init when system is chosen", () => {
    localStorage.setItem("ingleezy:theme", "system");
    systemDark = true;
    initTheme();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("lets an explicit choice override the system", () => {
    systemDark = true;
    setThemePreference("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(resolvedTheme()).toBe("light");
  });

  it("follows the OS live only in system mode", () => {
    setThemePreference("system");
    const unsub = initTheme();
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    systemDark = true;
    mediaListeners.forEach((fn) => fn());
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // An explicit choice pins the theme; later OS flips must not move it.
    setThemePreference("light");
    systemDark = false;
    systemDark = true;
    mediaListeners.forEach((fn) => fn());
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    unsub();
  });

  it("stores system as a choice of its own, since nothing stored means dark", () => {
    setThemePreference("dark");
    expect(localStorage.getItem("ingleezy:theme")).toBe("dark");
    systemDark = false;
    setThemePreference("system");
    expect(localStorage.getItem("ingleezy:theme")).toBe("system");
    expect(getThemePreference()).toBe("system");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

/**
 * Before the 2026-12-03 rebrand, "system" was stored by deleting the key, and
 * nothing stored meant "follow the OS". Now nothing stored means dark. People
 * who used the app before keep what they had; only a fresh device starts dark.
 */
describe("dark-default migration", () => {
  it("starts a fresh device on dark and marks it migrated", () => {
    migrateThemeDefault();
    expect(getThemePreference()).toBe("dark");
    expect(localStorage.getItem("ingleezy:theme-migrated")).toBe("1");
  });

  it("treats the brand migration's own flag as a fresh device", () => {
    // main.tsx runs runBrandMigration first, and it writes a flag on every
    // device; that must not count as having used the app before.
    runBrandMigration();
    migrateThemeDefault();
    expect(getThemePreference()).toBe("dark");
  });

  it("keeps an existing user on system when they had no theme stored", () => {
    localStorage.setItem("ingleezy:display-prefs", "{}");
    migrateThemeDefault();
    expect(getThemePreference()).toBe("system");
  });

  it("leaves an explicit choice alone", () => {
    localStorage.setItem("ingleezy:display-prefs", "{}");
    localStorage.setItem("ingleezy:theme", "light");
    migrateThemeDefault();
    expect(getThemePreference()).toBe("light");
  });

  it("runs once, so a later choice is never overwritten", () => {
    migrateThemeDefault();
    localStorage.setItem("ingleezy:display-prefs", "{}");
    setThemePreference("dark");
    migrateThemeDefault();
    expect(getThemePreference()).toBe("dark");
  });

  it("runs as part of initTheme", () => {
    localStorage.setItem("ingleezy:display-prefs", "{}");
    systemDark = false;
    initTheme();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
