import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, BookmarkPlus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useBulkAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { useMarkUnknowns } from "@/contexts/MarkUnknownsContext";

interface Props {
  source: string;
}

/**
 * Floating bottom bar shown when the user has marked any unknown words
 * via mark-mode. Saves them all to My Words in a single bulk insert,
 * preserving sentence context. Translations are fetched in parallel
 * via the word-enrichment edge function (best-effort).
 */
export const SaveUnknownsBar = ({ source }: Props) => {
  const { user } = useAuth();
  const { activeDialect } = useDialect();
  const { unknowns, clear, setEnabled, toggle } = useMarkUnknowns();
  const bulkAdd = useBulkAddUserVocabulary();
  const [saving, setSaving] = useState(false);

  const count = unknowns.size;
  if (count === 0) return null;

  const handleSave = async () => {
    if (!user) {
      toast.error("سجّل دخولك لتحفظ الكلمات");
      return;
    }
    setSaving(true);
    const entries = Array.from(unknowns.values());
    try {
      // Fetch translations in parallel (best-effort)
      const enriched = await Promise.all(
        entries.map(async (entry) => {
          // An English word is glossed the way a single tap on it is. Without a
          // meaning it is not a card yet, so it stays marked to try again.
          if (entry.english) {
            const { data } = await supabase.functions
              .invoke("translate-phrase", {
                body: { phrase: entry.english, dialect: activeDialect, mode: "word", direction: "en_to_ar" },
              })
              .catch(() => ({ data: null }));
            const meaning = typeof data?.translation === "string" ? data.translation.trim() : "";
            return {
              word_arabic: meaning,
              word_english: entry.english,
              source,
              sentence_text: entry.sentence_text,
              sentence_english: entry.sentence_english,
            };
          }
          try {
            const { data } = await supabase.functions.invoke("word-enrichment", {
              body: {
                word: entry.arabic,
                dialect: activeDialect,
                sentenceArabic: entry.sentence_text,
                sentenceEnglish: entry.sentence_english,
              },
            });
            return {
              word_arabic: entry.arabic,
              word_english: data?.definition || "",
              transliteration: data?.transliteration || null,
              source,
              sentence_text: entry.sentence_text,
              sentence_english: entry.sentence_english,
            };
          } catch {
            return {
              word_arabic: entry.arabic,
              word_english: "",
              source,
              sentence_text: entry.sentence_text,
              sentence_english: entry.sentence_english,
            };
          }
        })
      );

      // We need a per-word insert path because bulk hook doesn't currently
      // pass sentence_text. Use sequential inserts via the table directly.
      const ready = enriched.filter((e) => e.word_arabic);
      if (ready.length === 0) throw new Error("تعذّر جلب معاني الكلمات. حاول مرة أخرى.");
      const rows = ready.map((e) => ({
        user_id: user.id,
        word_arabic: e.word_arabic,
        word_english: e.word_english,
        // Left null on purpose: the word family is derived from the ENGLISH
        // side, and enrich-word-roots only fills rows where root IS NULL.
        // Writing anything here now would lock the card out of ever getting one.
        word_family: null,
        transliteration: (e as { transliteration?: string | null }).transliteration ?? null,
        source: e.source,
        dialect: activeDialect,
        sentence_text: e.sentence_text ?? null,
        sentence_english: e.sentence_english ?? null,
      }));

      const { data: inserted, error } = await supabase
        .from("user_vocabulary")
        .upsert(rows as any, {
          onConflict: "user_id,word_arabic,dialect",
          ignoreDuplicates: true,
        })
        .select("id");

      if (error) throw error;
      const added = inserted?.length ?? 0;
      const skipped = ready.length - added;
      toast.success(
        skipped > 0 ? `حُفظ ${added}، و${skipped} محفوظة من قبل` : `حُفظ ${added} في كلماتي`,
      );
      const missing = entries.filter((entry) => entry.english && !ready.some((e) => e.word_english === entry.english));
      clear();
      setEnabled(false);
      if (missing.length > 0) {
        missing.forEach(toggle);
        toast.error(`لم نجد معنى ${missing.length} منها، فبقيت معلّمة`);
      }
    } catch (e: any) {
      console.error("Bulk save failed", e);
      toast.error(e?.message || "تعذّر حفظ الكلمات");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-28 z-50 mx-auto w-[min(92vw,420px)] lg:bottom-6">
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 shadow-card">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            clear();
            setEnabled(false);
          }}
          disabled={saving}
          aria-label="إلغاء"
        >
          <X className="h-4 w-4" />
        </Button>
        <p className="min-w-0 flex-1 text-sm font-medium text-foreground">{`كلمات معلّمة: ${count}`}</p>
        <Button onClick={handleSave} disabled={saving} className="shrink-0">
          {saving ? <Loader2 className="animate-spin" /> : <BookmarkPlus />}
          {`احفظ ${count}`}
        </Button>
      </div>
    </div>
  );
};
