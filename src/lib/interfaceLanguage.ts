/**
 * Which language the interface chrome speaks.
 *
 *  - "ar":     Arabic chrome, right to left (the default; how the app was written).
 *  - "en":     English chrome, left to right.
 *  - "hybrid": English chrome, with an Arabic button that shows the Arabic of
 *              anything the learner taps. For learners who want to live in
 *              English but not get stuck.
 *
 * Only the chrome changes. Learning content (the English being studied, the
 * dialect explanations, glosses) is untouched in every mode.
 *
 * Kept in localStorage so the very first frame is right, and mirrored to
 * `profiles.interface_language` by `useInterfaceLanguage` so it follows the
 * learner across devices.
 */
export type InterfaceLanguage = "ar" | "en" | "hybrid";

export const INTERFACE_LANGUAGES: readonly InterfaceLanguage[] = ["ar", "en", "hybrid"];

export const DEFAULT_INTERFACE_LANGUAGE: InterfaceLanguage = "ar";

export function isInterfaceLanguage(value: unknown): value is InterfaceLanguage {
  return typeof value === "string" && (INTERFACE_LANGUAGES as readonly string[]).includes(value);
}

/** Whether the chrome renders in English (English and hybrid). */
export function isEnglishChrome(lang: InterfaceLanguage): boolean {
  return lang !== "ar";
}

const KEY = "ingleezy:interface-language";
const EVENT = "ingleezy:interface-language-changed";

export function loadInterfaceLanguage(): InterfaceLanguage {
  try {
    const raw = localStorage.getItem(KEY);
    return isInterfaceLanguage(raw) ? raw : DEFAULT_INTERFACE_LANGUAGE;
  } catch {
    return DEFAULT_INTERFACE_LANGUAGE;
  }
}

/**
 * The chrome's direction, for Radix parts that write their own `dir` and fall
 * back to left to right (Tabs, for one).
 */
export function chromeDir(): "rtl" | "ltr" {
  return isEnglishChrome(loadInterfaceLanguage()) ? "ltr" : "rtl";
}

export function saveInterfaceLanguage(lang: InterfaceLanguage) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private mode: the in-tab event below still switches this session */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function subscribeInterfaceLanguage(cb: () => void) {
  const handler = () => cb();
  window.addEventListener(EVENT, handler as EventListener);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler as EventListener);
    window.removeEventListener("storage", handler);
  };
}

/** Set `<html lang dir>` for a mode. Called before first render too, so there's no RTL flash. */
export function applyDocumentDirection(lang: InterfaceLanguage) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const english = isEnglishChrome(lang);
  root.lang = english ? "en" : "ar";
  root.dir = english ? "ltr" : "rtl";
  root.dataset.interfaceLanguage = lang;
}
