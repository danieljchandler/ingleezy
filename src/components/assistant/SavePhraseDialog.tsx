import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDialect } from "@/contexts/DialectContext";
import { useAddUserPhrase } from "@/hooks/useUserPhrases";
import { supabase } from "@/integrations/supabase/client";

/**
 * Save English the tutor said into My Phrases. The English is pre-filled but
 * editable: replies often carry more than one candidate, and the learner picks
 * what they actually want. The meaning is looked up for them and can be
 * changed; a card with no meaning on its back cannot be reviewed.
 */
export function SavePhraseDialog({
  open,
  onOpenChange,
  initialEnglish,
  source = "ask-ai",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialEnglish: string;
  source?: string;
}) {
  const { activeDialect } = useDialect();
  const addPhrase = useAddUserPhrase();
  const [english, setEnglish] = useState(initialEnglish);
  const [arabic, setArabic] = useState("");
  const [looking, setLooking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEnglish(initialEnglish);
    setArabic("");
    const phrase = initialEnglish.trim();
    if (!phrase || phrase.length > 300) return;
    let current = true;
    setLooking(true);
    void supabase.functions
      .invoke("translate-phrase", { body: { phrase, dialect: activeDialect, mode: "auto", direction: "en_to_ar" } })
      .then(({ data }) => {
        const meaning = (data as { translation?: unknown } | null)?.translation;
        // Never over something the learner has started to type.
        if (current && typeof meaning === "string") setArabic((typed) => typed || meaning.trim());
      })
      // No meaning found: the box is empty and theirs to fill.
      .catch(() => undefined)
      .finally(() => current && setLooking(false));
    return () => {
      current = false;
    };
  }, [open, initialEnglish, activeDialect]);

  const save = () => {
    if (!arabic.trim() || !english.trim()) {
      toast.error("العبارة الإنجليزية ومعناها مطلوبان.");
      return;
    }
    addPhrase.mutate(
      { phrase_arabic: arabic.trim(), phrase_english: english.trim(), source },
      {
        onSuccess: () => {
          toast.success("حُفظت في عباراتي");
          onOpenChange(false);
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : "تعذّر حفظ العبارة"),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">احفظ العبارة</DialogTitle>
          <DialogDescription>احفظ الجملة في «عباراتي» للمراجعة المتباعدة.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="save-phrase-english">الإنجليزية</Label>
            <Input
              id="save-phrase-english"
              dir="ltr"
              lang="en"
              className="font-english"
              value={english}
              onChange={(e) => setEnglish(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="save-phrase-arabic">المعنى بالعربية</Label>
            <Input
              id="save-phrase-arabic"
              dir="rtl"
              value={arabic}
              onChange={(e) => setArabic(e.target.value)}
              placeholder={looking ? "نبحث عن معناها…" : "ما معناها؟"}
              aria-busy={looking}
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={save} disabled={addPhrase.isPending} className="gap-2">
            {addPhrase.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            احفظ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
