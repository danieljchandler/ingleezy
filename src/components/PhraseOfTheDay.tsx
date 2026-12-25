import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DIALECT_LABELS } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useAddUserPhrase } from "@/hooks/useUserPhrases";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import type { PageAiContext } from "@/lib/pageAiContext";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { Button } from "@/components/ui/button";
import { WordArt } from "@/components/caption";
import { BookmarkPlus, RefreshCw, Check, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface PhraseData {
  /** The English phrase — the thing being learned. */
  phrase_english: string;
  /** Its dialect-Arabic gloss. */
  phrase_arabic: string;
  /** phonetic_ar — the English pronounced in Arabic letters. */
  transliteration: string;
  /** Usage note in the learner's dialect. */
  notes: string;
  dialect: string;
  date: string;
}

const cacheKey = (dialect: string, date: string) => `phraseOfDay:${dialect}:${date}`;
const seenKey = (dialect: string, date: string) => `phraseOfDay:seen:${dialect}:${date}`;

export const PhraseOfTheDay = () => {
  const { activeDialect } = useDialect();
  const { isAuthenticated } = useAuth();
  const addPhrase = useAddUserPhrase();

  const [phrase, setPhrase] = useState<PhraseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  // The English is the recall exercise: the learner reads the Arabic meaning,
  // tries to produce the English, then reveals to check.
  const [showEnglish, setShowEnglish] = useState(false);

  const today = new Date().toISOString().slice(0, 10);

  // Publish the displayed phrase to the Ask AI assistant, so "tell me about
  // the phrase of the day" is answered about THIS phrase, not an invented one.
  const aiContext = useMemo<PageAiContext | null>(() => {
    if (!phrase) return null;
    return {
      kind: "phrase",
      title: "عبارة اليوم",
      summary: `The learner's home screen is showing today's English Phrase of the Day, glossed in ${phrase.dialect} Arabic.`,
      content: [
        `Today's English Phrase of the Day (${phrase.date}):`,
        `English: ${phrase.phrase_english}`,
        `Arabic gloss (${phrase.dialect}): ${phrase.phrase_arabic}`,
        `Phonetic (Arabic letters): ${phrase.transliteration}`,
        phrase.notes && `Notes: ${phrase.notes}`,
        !showEnglish &&
          "(The English is still hidden on screen — the learner hasn't tapped to reveal it yet.)",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }, [phrase, showEnglish]);
  usePageAiContext(aiContext);

  const fetchPhrase = async (force = false) => {
    setLoading(true);
    setFailed(false);
    setSaved(false);
    setShowEnglish(false);
    try {
      if (!force) {
        const cached = localStorage.getItem(cacheKey(activeDialect, today));
        if (cached) {
          setPhrase(JSON.parse(cached));
          setLoading(false);
          return;
        }
      }
      // Track categories already shown today so Refresh rotates to a new bucket.
      let avoidCategories: string[] = [];
      try {
        avoidCategories = JSON.parse(localStorage.getItem(seenKey(activeDialect, today)) || "[]");
      } catch { avoidCategories = []; }

      const body: Record<string, unknown> = {
        dialect: activeDialect,
        seed: force ? `${today}-${Date.now()}` : today,
      };
      if (force && avoidCategories.length) body.avoidCategories = avoidCategories;

      let data: any = null;
      let lastErr: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await supabase.functions.invoke("phrase-of-the-day", { body });
        if (!res.error && res.data && !res.data.error) {
          data = res.data;
          lastErr = null;
          break;
        }
        if (res.data?.fallback) {
          toast.error(res.data.message || "عبارة اليوم غير متوفرة الآن.");
          lastErr = null;
          break;
        }
        lastErr = res.error || new Error(res.data?.error || "Unknown error");
        const msg = String(lastErr?.message || lastErr);
        if (!/Failed to send|fetch|network|load failed/i.test(msg)) break;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
      if (!data) {
        if (lastErr) throw lastErr;
        setFailed(true);
        return;
      }
      setPhrase(data);

      // Record this category as seen for the day.
      const cat = data?.category || data?._meta?.category;
      if (cat && !avoidCategories.includes(cat)) {
        try {
          localStorage.setItem(
            seenKey(activeDialect, today),
            JSON.stringify([...avoidCategories, cat].slice(-20)),
          );
        } catch { /* ignore quota */ }
      }

      // Don't cache phrases that needed MSA repair — they may still be borderline.
      const repairs = Number(data?._meta?.msaRepairs ?? 0);
      if (repairs === 0 && !force) {
        localStorage.setItem(cacheKey(activeDialect, today), JSON.stringify(data));
      }
    } catch (e: any) {
      console.warn("[PhraseOfTheDay] fetch failed:", e?.message || e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPhrase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDialect]);

  const handleSave = async () => {
    if (!isAuthenticated) {
      toast.error("سجّل دخولك لتحفظ العبارات");
      return;
    }
    if (!phrase) return;
    try {
      await addPhrase.mutateAsync({
        phrase_arabic: phrase.phrase_arabic,
        phrase_english: phrase.phrase_english,
        phonetic_ar: phrase.transliteration,
        notes: phrase.notes,
        source: "phrase-of-the-day",
      });
      setSaved(true);
      toast.success("حُفظت في بطاقاتك");
    } catch (e: any) {
      toast.error(e.message || "تعذّر الحفظ");
    }
  };

  return (
    <section aria-labelledby="phrase-of-the-day" className="w-full rounded-[28px] bg-card p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="phrase-of-the-day" className="font-sans text-lg font-semibold leading-7">عبارة اليوم</h2>
          <p className="text-[13px] leading-5 text-muted-foreground">{`المعنى بالعربية · ${DIALECT_LABELS[activeDialect]}`}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="block w-20 [container-type:inline-size]">
            <WordArt word="Phrase" arabic="عبارة" max={1.6} className="text-start" />
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => fetchPhrase(true)}
            disabled={loading}
            title="عبارة جديدة"
            aria-label="جدّد العبارة"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {loading && !phrase ? (
        <div role="status" className="py-8 text-center text-sm text-muted-foreground">
          جارٍ تجهيز عبارة اليوم…
        </div>
      ) : phrase ? (
        <div className="space-y-3">
          {showEnglish ? (
            <p className="text-2xl font-semibold leading-relaxed">
              <bdi dir="ltr" className="font-english">{phrase.phrase_english}</bdi>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setShowEnglish(true)}
              aria-label="اكشف العبارة بالإنجليزية"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-muted px-4 text-sm font-semibold transition-colors hover:bg-foreground/15"
            >
              <Eye className="h-4 w-4" aria-hidden />
              اضغط لترى الإنجليزية
            </button>
          )}

          <p dir="rtl" data-no-translate className="font-arabic text-base font-medium">{phrase.phrase_arabic}</p>

          {showEnglish && (
            <p dir="rtl" data-no-translate className="font-arabic text-sm text-muted-foreground">{phrase.transliteration}</p>
          )}

          {phrase.notes && (
            <p dir="rtl" className="border-s-2 border-foreground/30 ps-3 font-arabic text-[13px] leading-relaxed text-muted-foreground">
              {phrase.notes}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button onClick={handleSave} disabled={saved || addPhrase.isPending} className="h-11 flex-1">
              {saved ? <Check className="h-4 w-4" aria-hidden /> : <BookmarkPlus className="h-4 w-4" aria-hidden />}
              {saved ? "محفوظة" : "احفظها كبطاقة"}
            </Button>
            <AskAISentence
              arabic={phrase.phrase_arabic}
              english={phrase.phrase_english}
              variant="chip"
              className="h-11 rounded-2xl border-foreground/40 bg-transparent px-4 text-sm"
            />
            {showEnglish && (
              <Button
                size="icon"
                variant="outline"
                onClick={() => setShowEnglish(false)}
                title="أخفِ الإنجليزية"
                aria-label="أخفِ الإنجليزية"
              >
                <EyeOff className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      ) : failed ? (
        <div role="status" className="py-4 text-center text-sm text-muted-foreground">
          <p>تعذّر تحميل عبارة اليوم.</p>
          <button
            type="button"
            onClick={() => fetchPhrase()}
            className="mt-1 min-h-11 px-3 font-semibold text-foreground underline underline-offset-4"
          >
            أعد المحاولة
          </button>
        </div>
      ) : null}
    </section>
  );
};
