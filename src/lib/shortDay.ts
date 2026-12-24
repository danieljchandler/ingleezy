import { isEnglishChrome, loadInterfaceLanguage } from "@/lib/interfaceLanguage";

/** A list row's date, "24 December", in the interface's language and with Latin digits. */
export function shortDay(iso: string): string {
  const locale = isEnglishChrome(loadInterfaceLanguage()) ? "en" : "ar-u-nu-latn";
  return new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long" });
}
