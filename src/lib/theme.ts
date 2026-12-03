/**
 * Dark mode — brand-guide palette, Gen-Z expectation, video-app default.
 *
 * The `.dark` token block sat in index.css with nothing ever applying the
 * class, so dark mode was dead CSS. Three states now: an explicit choice
 * stored under `ingleezy:theme`, or "system", which follows
 * `prefers-color-scheme` live. Applied before first paint from main.tsx so
 * there is no light flash on a dark device.
 *
 * Nothing stored means dark: the brand ("Caption · Rec", 2026-12-03) is a
 * graphite design, and index.html ships `class="dark"` so the first paint
 * matches. "system" is therefore stored as a choice of its own.
 */

export type ThemePreference = "light" | "dark" | "system";

const KEY = "ingleezy:theme";

export function getThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    /* storage unavailable → the default */
  }
  return "dark";
}

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

/** The mode actually in effect once "system" is resolved. */
export function resolvedTheme(pref: ThemePreference = getThemePreference()): "light" | "dark" {
  if (pref === "system") return systemPrefersDark() ? "dark" : "light";
  return pref;
}

function apply(pref: ThemePreference) {
  const dark = resolvedTheme(pref) === "dark";
  document.documentElement.classList.toggle("dark", dark);
  // Keep the browser chrome (address bar, status bar) on-brand per mode.
  const meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (meta) meta.setAttribute("content", dark ? "#161616" : "#F2F2F2");
}

export function setThemePreference(pref: ThemePreference) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* storage unavailable — still apply for this session */
  }
  apply(pref);
}

const MIGRATED = "ingleezy:theme-migrated";

/**
 * Dark became the default on 2026-12-03. Before that, "system" was stored by
 * deleting the key, so an existing user with no key had been following the OS,
 * possibly by explicit choice. Keep them there; only a device that has never
 * run the app starts dark. Runs once per device.
 */
export function migrateThemeDefault() {
  try {
    if (localStorage.getItem(MIGRATED)) return;
    const hasChoice = localStorage.getItem(KEY) !== null;
    // Startup flags (this one, and brandMigration's "ingleezy:migrated:v1",
    // written on every device) say nothing about having used the app.
    const usedBefore = Object.keys(localStorage).some(
      (k) => k.startsWith("ingleezy:") && k !== MIGRATED && !k.startsWith("ingleezy:migrated:"),
    );
    if (!hasChoice && usedBefore) localStorage.setItem(KEY, "system");
    localStorage.setItem(MIGRATED, "1");
  } catch {
    /* storage unavailable: nothing to migrate */
  }
}

/** Call once at startup, before render. Returns an unsubscribe for tests. */
export function initTheme(): () => void {
  migrateThemeDefault();
  apply(getThemePreference());
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  if (!media?.addEventListener) return () => {};
  const onChange = () => {
    // Only "system" follows the OS; an explicit choice stays put.
    if (getThemePreference() === "system") apply("system");
  };
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
