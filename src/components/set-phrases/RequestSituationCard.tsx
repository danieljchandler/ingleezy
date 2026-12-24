import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Check, Loader2, Plus } from "lucide-react";
import { SpeakButton } from "@/components/shared/SpeakButton";
import { supabase } from "@/integrations/supabase/client";
import { useDialect } from "@/contexts/DialectContext";
import { useAddUserPhrase } from "@/hooks/useUserPhrases";
import { arCount } from "@/lib/strings";
import { dialectName } from "@/lib/watch";
import { toast } from "sonner";

interface GeneratedPhrase {
  phrase_arabic: string;
  phrase_english: string;
  literal?: string;
  transliteration: string;
  notes?: string;
}

const SUGGESTIONS = [
  "طلب قهوة في مقهى",
  "مقابلة وظيفية بالإنجليزية",
  "تسجيل الوصول في المطار",
  "التحدث مع خدمة العملاء",
  "التعرّف على زملاء جدد",
];

export const RequestSituationCard = () => {
  const { activeDialect } = useDialect();
  const addPhrase = useAddUserPhrase();
  const [situation, setSituation] = useState("");
  const [loading, setLoading] = useState(false);
  const [phrases, setPhrases] = useState<GeneratedPhrase[]>([]);
  const [saved, setSaved] = useState<Set<number>>(new Set());

  const generate = async () => {
    const s = situation.trim();
    if (s.length < 3) {
      toast.error("صف الموقف بجملة أو جملتين.");
      return;
    }
    setLoading(true);
    setPhrases([]);
    setSaved(new Set());
    try {
      const { data, error } = await supabase.functions.invoke("request-situation-phrases", {
        body: { situation: s, dialect: activeDialect, count: 6 },
      });
      if (error) {
        console.warn("Could not write phrases for the situation", error);
        toast.error("تعذّرت كتابة العبارات. حاول مرة أخرى.");
        return;
      }
      if ((data as any)?.error) throw new Error((data as any).message || (data as any).error);
      setPhrases(((data as any)?.phrases ?? []) as GeneratedPhrase[]);
      if (!((data as any)?.phrases ?? []).length) toast.error("لم تصل عبارات، جرّب صياغة أخرى.");
    } catch (e: any) {
      toast.error(e?.message ?? "تعذّر توليد العبارات");
    } finally {
      setLoading(false);
    }
  };

  const save = async (idx: number) => {
    const p = phrases[idx];
    try {
      await addPhrase.mutateAsync({
        phrase_arabic: p.phrase_arabic,
        phrase_english: p.phrase_english,
        phonetic_ar: p.transliteration,
        notes: p.notes || undefined,
        source: `situation:${situation.trim().slice(0, 80)}`,
        dialect: activeDialect,
      });
      setSaved((prev) => new Set(prev).add(idx));
      toast.success("حُفظت في عباراتي");
    } catch (e: any) {
      toast.error(e?.message ?? "تعذّر الحفظ");
    }
  };

  const saveAll = async () => {
    let kept = 0;
    let missed = 0;
    for (let i = 0; i < phrases.length; i++) {
      if (saved.has(i)) continue;
      try {
        await addPhrase.mutateAsync({
          phrase_arabic: phrases[i].phrase_arabic,
          phrase_english: phrases[i].phrase_english,
          phonetic_ar: phrases[i].transliteration,
          notes: phrases[i].notes || undefined,
          source: `situation:${situation.trim().slice(0, 80)}`,
          dialect: activeDialect,
        });
        setSaved((prev) => new Set(prev).add(i));
        kept += 1;
      } catch {
        // One failure (often a phrase already kept) must not stop the rest.
        missed += 1;
      }
    }
    if (missed === 0) toast.success("حُفظت كل العبارات");
    else if (kept > 0) toast.success(`حُفظ ${kept}، ولم يُحفظ ${missed}`);
    else toast.error("لم تُحفظ العبارات. حاول مرة أخرى.");
  };

  return (
    <section>
      <h2 className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">هل تريد عبارات لموقف معيّن؟</h2>
      <p className="mt-2 text-[15px] leading-7 text-muted-foreground">
        {`صف الموقف بالعربية أو بالإنجليزية، ونكتب لك عبارات إنجليزية طبيعية مع معناها بلهجتك (${dialectName(activeDialect)}).`}
      </p>

      <Textarea
        value={situation}
        onChange={(e) => setSituation(e.target.value)}
        placeholder="مثلاً: طلب إجازة يوم من مديرك"
        aria-label="الموقف"
        dir="auto"
        className="mt-3 min-h-20 text-base"
        disabled={loading}
      />

      <div className="mt-2 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSituation(s)}
            disabled={loading}
            className="min-h-11 rounded-full bg-card px-4 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {s}
          </button>
        ))}
      </div>

      <Button size="lg" onClick={generate} disabled={loading} className="mt-3 w-full">
        {loading && <Loader2 className="animate-spin" />}
        {loading ? "نكتب العبارات…" : "اكتب لي عبارات"}
      </Button>

      {phrases.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
            <p className="text-[15px] font-semibold leading-7">
              {arCount(phrases.length, { one: "عبارة واحدة", two: "عبارتان", few: "عبارات", many: "عبارة" })}
            </p>
            <Button size="sm" variant="outline" onClick={saveAll} disabled={addPhrase.isPending}>
              احفظ الكل
            </Button>
          </div>
          <ul>
            {phrases.map((p, i) => (
              <li key={i} className="border-b border-border py-3">
                <div className="flex items-start gap-2" dir="ltr">
                  <p lang="en" data-no-translate className="min-w-0 flex-1 font-english text-lg font-semibold leading-7">{p.phrase_english}</p>
                  <SpeakButton text={p.phrase_english} label="استمع إلى العبارة" className="-my-2" />
                </div>
                <div data-no-translate lang="ar" className="font-arabic">
                  {p.transliteration && <p dir="rtl" className="text-[13px] leading-6 text-muted-foreground">{p.transliteration}</p>}
                  <p dir="rtl" className="text-base leading-8">{p.phrase_arabic}</p>
                </div>
                {p.literal && (
                  <p dir="rtl" className="font-arabic text-sm leading-6 text-muted-foreground">
                    <span className="me-1 font-semibold">حرفياً:</span>
                    <span data-no-translate>{p.literal}</span>
                  </p>
                )}
                {p.notes && <p dir="rtl" lang="ar" data-no-translate className="mt-1 font-arabic text-sm leading-6 text-muted-foreground">{p.notes}</p>}
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  onClick={() => save(i)}
                  disabled={saved.has(i) || addPhrase.isPending}
                >
                  {saved.has(i) ? <Check /> : <Plus />}
                  {saved.has(i) ? "محفوظة" : "احفظ"}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
