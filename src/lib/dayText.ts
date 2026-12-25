import { isEnglishChrome, loadInterfaceLanguage } from "@/lib/interfaceLanguage";
import { parseLocalDate } from "@/lib/localDate";

/** The interface's language as a date locale: Gregorian, with Latin digits. */
const locale = () => (isEnglishChrome(loadInterfaceLanguage()) ? "en-GB" : "ar-u-nu-latn-ca-gregory");

/** Dates arrive as a day key ("2026-12-24"), which means that day here, or as a timestamp. */
const toDate = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? parseLocalDate(value) : new Date(value));

/** "الخميس" */
export const weekdayText = (value: string) => toDate(value).toLocaleDateString(locale(), { weekday: "long" });

/** "الخميس 24 ديسمبر" */
export const fullDayText = (value: string) =>
  toDate(value).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });

/** "24 ديسمبر" */
export const dayMonthText = (value: string) => toDate(value).toLocaleDateString(locale(), { day: "numeric", month: "long" });

/** "ديسمبر 2026" */
export const monthYearText = (value: string) => toDate(value).toLocaleDateString(locale(), { month: "long", year: "numeric" });

/** "خميس", "Thu": a weekday narrow enough to stand under a bar. */
export const weekdayShort = (value: string) =>
  toDate(value).toLocaleDateString(locale(), { weekday: "short" }).replace(/^ال/, "");
