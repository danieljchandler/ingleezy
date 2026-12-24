import { useCallback, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { aiFailure, invokeFailure, type AiFailure } from "@/lib/aiFailure";

export interface TranslatedSentence {
  /** The English sentence, verbatim from the pasted text. */
  english: string;
  /** Its natural dialect-Arabic translation. */
  arabic: string;
  /** Word-for-word Arabic gloss preserving the English word order. */
  literal: string;
  /** Optional idiom/register note in the learner's dialect. */
  note?: string;
}

export interface TranslateTextResult {
  /** Historical key name: the dialect the glosses are written in. */
  detected_dialect: "Gulf" | "Egyptian" | "Yemeni";
  sentences: TranslatedSentence[];
  used_dialect: string;
}

type DialectOpt = "auto" | "Gulf" | "Egyptian" | "Yemeni";

export function useTranslateText() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TranslateTextResult | null>(null);
  const [failure, setFailure] = useState<AiFailure | null>(null);

  const translate = useCallback(async (text: string, dialect: DialectOpt = "auto") => {
    setLoading(true);
    setFailure(null);
    setResult(null);
    const { data, error } = await supabase.functions.invoke("translate-text", { body: { text, dialect } });
    // A reply without sentences is a failure too: shown as a result it would
    // read as "your text had nothing in it".
    if (error) setFailure(await invokeFailure(error));
    else if (!Array.isArray(data?.sentences) || data.sentences.length === 0) setFailure(aiFailure(0));
    else setResult(data as TranslateTextResult);
    setLoading(false);
  }, []);

  const reset = useCallback(() => {
    setResult(null);
    setFailure(null);
  }, []);

  return { translate, loading, result, failure, reset };
}
