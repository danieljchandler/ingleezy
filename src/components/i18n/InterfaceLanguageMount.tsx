import { useEffect, useState } from "react";
import { useInterfaceLanguage } from "@/hooks/useInterfaceLanguage";
import { applyDocumentDirection, isEnglishChrome } from "@/lib/interfaceLanguage";
import { startDomTranslation, type DomTranslation } from "@/lib/i18n/domTranslator";
import { createTranslator } from "@/lib/i18n/translate";
import { HybridHelper } from "./HybridHelper";

/**
 * Applies the learner's interface language to the whole app: sets the page
 * direction, runs the English layer over the Arabic chrome in English and
 * hybrid modes, and shows the Arabic helper in hybrid mode.
 *
 * The dictionary (~190 KB) is only fetched once English is switched on, so
 * Arabic-interface learners never download it.
 */
export function InterfaceLanguageMount() {
  const { language } = useInterfaceLanguage();
  const english = isEnglishChrome(language);
  const [translation, setTranslation] = useState<DomTranslation | null>(null);
  // Hybrid's "show the whole page in Arabic" pauses the English layer.
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    applyDocumentDirection(english && !paused ? language : "ar");
  }, [language, english, paused]);

  useEffect(() => {
    if (!english || paused) return;
    let cancelled = false;
    let running: DomTranslation | null = null;
    void import("@/lib/i18n/en.json").then((mod) => {
      if (cancelled) return;
      running = startDomTranslation(document.documentElement, createTranslator(mod.default));
      setTranslation(running);
    });
    return () => {
      cancelled = true;
      running?.stop();
      setTranslation(null);
    };
  }, [english, paused]);

  useEffect(() => {
    if (language !== "hybrid") setPaused(false);
  }, [language]);

  if (language !== "hybrid") return null;
  return <HybridHelper translation={translation} paused={paused} onPausedChange={setPaused} />;
}
