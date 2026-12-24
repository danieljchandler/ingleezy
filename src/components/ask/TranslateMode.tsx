import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Composer } from "@/components/assistant/Composer";
import { FailureCard } from "@/components/assistant/FailureCard";
import { ThinkingBubble } from "@/components/assistant/ThinkingBubble";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DIALECT_LABELS, dialectModuleOf } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useSavedTranslations } from "@/hooks/useSavedTranslations";
import { useTranslateText } from "@/hooks/useTranslateText";
import { cn } from "@/lib/utils";
import { SentenceBreakdown } from "./SentenceBreakdown";
import { CHIP } from "./chip";

type DialectOpt = "auto" | "Gulf" | "Egyptian" | "Yemeni";

const EXAMPLES = [
  { label: "رسالة", text: "Hey, long time no see! Wanna grab a coffee tomorrow morning? My treat." },
  {
    label: "بريد إلكتروني",
    text: "Thanks for reaching out. I'll get back to you by the end of the week once I've had a chance to look into it.",
  },
];

/** The longest text translate-text takes. */
const MAX_TEXT = 4000;

interface TranslateModeProps {
  /** A question handed over by the Ask page: put in the box and translated once. */
  initialQuery?: string;
  /** Called with the text that was answered, or null while there is no answer. */
  onAnswered?: (query: string | null) => void;
}

/** Translate, as a mode of the Ask page: English in, its meaning sentence by sentence out. */
const TranslateMode = ({ initialQuery, onAnswered }: TranslateModeProps) => {
  const { activeDialect } = useDialect();
  const { isAuthenticated } = useAuth();
  const { translate, loading, result, failure, reset } = useTranslateText();
  const { save } = useSavedTranslations();

  const [text, setText] = useState("");
  const [dialectOpt, setDialectOpt] = useState<DialectOpt>("auto");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // The text the current result answers: by the time it is saved, the box may hold something else.
  const submitted = useRef("");

  const onSave = async () => {
    if (!result) return;
    setSaving(true);
    try {
      await save({
        source_text: submitted.current,
        source_dialect: dialectOpt === "auto" ? null : dialectOpt,
        detected_dialect: result.detected_dialect,
        sentences: result.sentences,
      });
      setSaved(true);
      toast.success("حُفظت، ستجدها في «المحفوظة»");
    } catch {
      toast.error("تعذّر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  const run = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_TEXT) {
      toast.error("النص طويل (الحد ٤٠٠٠ حرف تقريباً)");
      return;
    }
    setSaved(false);
    submitted.current = trimmed;
    // "auto" means the learner's own dialect: there is nothing to detect about
    // pasted English.
    await translate(trimmed, dialectOpt === "auto" ? (activeDialect as DialectOpt) : dialectOpt);
  };

  // Run the Ask page's question once, on mount. Over-long text is cut to what
  // the function takes rather than refused, since the learner did not type it here.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (!initialQuery?.trim() || askedInitial.current) return;
    askedInitial.current = true;
    // The box shows exactly what is sent, so the counter and a later save
    // match the answer on screen.
    const cut = initialQuery.trim().slice(0, MAX_TEXT);
    setText(cut);
    void run(cut);
    // run reads state through closures that are fresh on mount; once is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    onAnswered?.(result && result.sentences.length > 0 ? submitted.current : null);
  }, [result, onAnswered]);

  const onReset = () => {
    setText("");
    setSaved(false);
    reset();
  };

  return (
    <div className="space-y-5">
      <Composer
        size="page"
        value={text}
        onValueChange={setText}
        onSubmit={() => void run(text)}
        placeholder="الصق النص الإنجليزي هنا…"
        label="النص الإنجليزي"
        sendLabel="ترجم"
        busy={loading}
        dictationLanguage="en"
        maxLength={4200}
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>لهجة الشرح</span>
          <Select value={dialectOpt} onValueChange={(v) => setDialectOpt(v as DialectOpt)}>
            <SelectTrigger aria-label="لهجة الشرح" className="h-9 w-28 text-xs coarse:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">لهجتي</SelectItem>
              <SelectItem value="Gulf">{DIALECT_LABELS.Gulf}</SelectItem>
              <SelectItem value="Egyptian">{DIALECT_LABELS.Egyptian}</SelectItem>
              <SelectItem value="Yemeni">{DIALECT_LABELS.Yemeni}</SelectItem>
            </SelectContent>
          </Select>
          {text && (
            <>
              <span dir="ltr" className={cn("tabular-nums", text.length > MAX_TEXT && "font-semibold text-destructive")}>
                {text.length}/{MAX_TEXT}
              </span>
              <button
                type="button"
                onClick={onReset}
                disabled={loading}
                className="min-h-9 px-1 font-medium text-foreground underline underline-offset-4 disabled:opacity-60 coarse:min-h-11"
              >
                امسح
              </button>
            </>
          )}
        </span>
      </Composer>

      {!result && !loading && !failure && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted-foreground">جرّب مثالاً:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex.label} type="button" onClick={() => setText(ex.text)} className={CHIP}>
              {ex.label}
            </button>
          ))}
        </div>
      )}

      {loading && <ThinkingBubble />}
      {failure && !loading && <FailureCard failure={failure} onRetry={() => void run(submitted.current)} />}

      {result && !loading && (
        <section>
          <div className="flex flex-wrap justify-between gap-x-3 border-t border-foreground/70 pt-2 text-xs leading-5 text-muted-foreground">
            <span>{`الشرح بال${DIALECT_LABELS[dialectModuleOf(result.detected_dialect)]}`}</span>
            <span>المس أي كلمة إنجليزية لترى معناها وتحفظها</span>
          </div>
          <SentenceBreakdown sentences={result.sentences} />
          {isAuthenticated && (
            <div className="flex flex-wrap gap-2 pt-5">
              <Button onClick={onSave} disabled={saving || saved} variant={saved ? "secondary" : "default"}>
                {saving ? <Loader2 className="animate-spin" /> : saved ? <Check /> : <Save />}
                {saving ? "جارٍ الحفظ…" : saved ? "محفوظة" : "احفظ الترجمة"}
              </Button>
              <Button asChild variant="outline">
                <Link to="/my-words">اذهب إلى كلماتي</Link>
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default TranslateMode;
