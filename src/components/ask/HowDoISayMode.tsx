import { useState, useCallback, useEffect, useRef } from "react";
import { Bookmark, BookmarkCheck, Check, ChevronDown, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { Composer } from "@/components/assistant/Composer";
import { FailureCard } from "@/components/assistant/FailureCard";
import { ThinkingBubble } from "@/components/assistant/ThinkingBubble";
import { Button } from "@/components/ui/button";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useAddUserPhrase } from "@/hooks/useUserPhrases";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { supabase } from "@/integrations/supabase/client";
import { aiFailure, invokeFailure, type AiFailure } from "@/lib/aiFailure";
import { arCount } from "@/lib/strings";
import { cn } from "@/lib/utils";
import type { VocabItem } from "@/types/transcript";
import { CHIP } from "./chip";

interface PhraseTranslation {
  english: string;
  arabic: string;
  phonetic_ar: string;
  context: string;
  naturalness: number;
  isPreferred: boolean;
}

type InputMode = "translation" | "scenario" | "conversation";

interface HowDoISayResult {
  phrase: string;
  inputMode: InputMode;
  detectedContext?: string;
  situationSummary?: string;
  translations: PhraseTranslation[];
  vocabulary: VocabItem[];
  usageNotes_ar?: string;
}

const NaturalnessStars = ({ value }: { value: number }) => (
  <div role="img" className="flex gap-0.5" aria-label={`الطبيعية ${value} من ٥`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Star
        key={i}
        className={cn(
          "h-3.5 w-3.5",
          i <= value ? "fill-foreground text-foreground" : "text-muted-foreground/40",
        )}
      />
    ))}
  </div>
);

/** What the box takes, with a line of each to try. */
const USES = [
  {
    title: "ترجم عبارة",
    body: "اكتب أي كلمة أو عبارة بالعربية وسنعطيك أفضل طريقة لقولها بالإنجليزية.",
    examples: ["أنا متعب جداً", "هل يمكننا الذهاب الآن؟", "شكراً جزيلاً"],
  },
  {
    title: "صف موقفاً",
    body: "اشرح السياق واسأل ماذا يجب أن تقول.",
    examples: ["أنا في مطعم وأريد أن أطلب مزيداً من الماء", "أحتاج أن أعتذر بأدب عن دعوة زميل"],
  },
  { title: "الصق محادثة", body: "الصق محادثة أو رسائل نصية واحصل على اقتراح رد بالإنجليزية.", examples: [] },
];

const MODE_LABEL: Record<InputMode, string> = { translation: "ترجمة", scenario: "موقف", conversation: "محادثة" };

const ANSWER_TITLE: Record<InputMode, string> = {
  translation: "طرق قولها بالإنجليزية",
  scenario: "ماذا تقول في هذا الموقف",
  conversation: "كيف ترد",
};

function countLabel(mode: InputMode, n: number): string {
  if (mode === "scenario")
    return arCount(n, { one: "اقتراح واحد لما تقوله", two: "اقتراحان لما تقوله", few: "اقتراحات لما تقوله", many: "اقتراحاً لما تقوله" });
  if (mode === "conversation")
    return arCount(n, { one: "رد مقترح واحد", two: "ردان مقترحان", few: "ردود مقترحة", many: "رداً مقترحاً" });
  return arCount(n, { one: "طريقة واحدة لقولها", two: "طريقتان لقولها", few: "طرق لقولها", many: "طريقة لقولها" });
}

interface HowDoISayModeProps {
  /** A question handed over by the Ask page: put in the box and asked once. */
  initialQuery?: string;
  /** Called with the text that was answered, or null while there is no answer. */
  onAnswered?: (query: string | null) => void;
}

/**
 * How do I say, as a mode of the Ask page: Arabic (or a situation, or a pasted
 * chat) in, the natural English out.
 */
const HowDoISayMode = ({ initialQuery, onAnswered }: HowDoISayModeProps) => {
  const { isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const addUserVocabulary = useAddUserVocabulary();
  const addUserPhrase = useAddUserPhrase();

  const [phraseInput, setPhraseInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<HowDoISayResult | null>(null);
  const [failure, setFailure] = useState<AiFailure | null>(null);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());
  const [savedPhrases, setSavedPhrases] = useState<Set<string>>(new Set());
  const [showInstructions, setShowInstructions] = useState(true);

  // The text the current result answers, for onAnswered.
  const submitted = useRef<string | null>(null);

  const ask = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    submitted.current = trimmed;

    setIsLoading(true);
    setResult(null);
    setFailure(null);
    setSavedWords(new Set());
    setSavedPhrases(new Set());

    const { data, error } = await supabase.functions.invoke("how-do-i-say", {
      body: { phrase: trimmed, dialect: activeDialect },
    });
    // The function can also answer 200 with `success: false`, or with nothing in it.
    const answer = data?.success ? (data.result as HowDoISayResult | undefined) : undefined;
    if (error || !answer?.translations?.length) {
      console.warn("how-do-i-say failed", error ?? data?.error);
      setFailure(error ? await invokeFailure(error) : aiFailure(0));
    } else {
      setResult({ ...answer, vocabulary: answer.vocabulary ?? [] });
    }
    setIsLoading(false);
  };

  // Ask the Ask page's question once, on mount.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (!initialQuery?.trim() || askedInitial.current) return;
    askedInitial.current = true;
    setPhraseInput(initialQuery);
    setShowInstructions(false);
    void ask(initialQuery);
    // ask reads state through closures that are fresh on mount; once is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    onAnswered?.(result ? submitted.current ?? result.phrase : null);
  }, [result, onAnswered]);

  const handleSaveWord = useCallback(
    async (word: VocabItem) => {
      if (!isAuthenticated) {
        toast.error("سجّل الدخول لحفظ الكلمات");
        return;
      }
      if (savedWords.has(word.english)) return;

      try {
        await addUserVocabulary.mutateAsync({
          word_arabic: word.arabic,
          word_english: word.english,
          word_family: word.root,
          source: "how-do-i-say",
        });
        setSavedWords((prev) => new Set(prev).add(word.english));
        toast.success("حُفظت في كلماتي!", { description: word.english });
      } catch {
        toast.error("تعذّر حفظ الكلمة");
      }
    },
    [isAuthenticated, addUserVocabulary, savedWords],
  );

  const handleSavePhrase = useCallback(
    async (translation: PhraseTranslation) => {
      if (!isAuthenticated) {
        toast.error("سجّل الدخول لحفظ العبارات");
        return;
      }
      if (savedPhrases.has(translation.english)) return;

      try {
        await addUserPhrase.mutateAsync({
          // Flipped semantics: the ENGLISH phrase is what is being learned;
          // the Arabic gloss rides in phrase_arabic. phonetic_ar carries the
          // Arabic-script phonetic rendering of the English.
          phrase_arabic: translation.arabic,
          phrase_english: translation.english,
          phonetic_ar: translation.phonetic_ar,
          notes: translation.context || undefined,
          source: "how-do-i-say",
        });
        setSavedPhrases((prev) => new Set(prev).add(translation.english));
        toast.success("حُفظت العبارة!", { description: translation.english });
      } catch {
        toast.error("تعذّر حفظ العبارة");
      }
    },
    [isAuthenticated, addUserPhrase, savedPhrases],
  );

  const clear = () => {
    setResult(null);
    setPhraseInput("");
    setSavedWords(new Set());
    setSavedPhrases(new Set());
  };

  return (
    <div className="space-y-5">
      <Composer
        size="page"
        value={phraseInput}
        onValueChange={setPhraseInput}
        onSubmit={() => void ask(phraseInput)}
        placeholder="اكتب عبارة، أو صف موقفاً، أو الصق محادثة…"
        label="ما الذي تريد قوله"
        sendLabel="اسأل"
        busy={isLoading}
      />

      {isLoading && <ThinkingBubble />}
      {failure && !isLoading && <FailureCard failure={failure} onRetry={() => void ask(submitted.current ?? "")} />}

      {!result && !isLoading && !failure && (
        <section>
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between gap-3 border-t border-foreground/70 text-start text-sm font-semibold"
            onClick={() => setShowInstructions((v) => !v)}
            aria-expanded={showInstructions}
          >
            كيف تستخدم هذه الصفحة
            <ChevronDown className={cn("h-4 w-4 transition-transform", showInstructions && "rotate-180")} aria-hidden />
          </button>
          {showInstructions && (
            <ul>
              {USES.map((use) => (
                <li key={use.title} className="border-b border-border py-3 last:border-0">
                  <p className="text-[15px] font-semibold leading-6">{use.title}</p>
                  <p className="text-[13px] leading-5 text-muted-foreground">{use.body}</p>
                  {use.examples.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {use.examples.map((example) => (
                        <button key={example} data-no-translate type="button" className={CHIP} onClick={() => setPhraseInput(example)}>
                          {example}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {result && !isLoading && (
        <section className="space-y-6">
          <div className="border-t border-foreground/70 pt-2">
            <div className="flex justify-between gap-3 text-xs leading-5 text-muted-foreground">
              <span>{MODE_LABEL[result.inputMode]}</span>
              <span>{countLabel(result.inputMode, result.translations.length)}</span>
            </div>
            <h2 className="mt-2 text-xl font-semibold leading-8">{ANSWER_TITLE[result.inputMode]}</h2>
            {result.detectedContext && (
              <p data-no-translate dir="auto" className="text-start text-sm leading-6 text-muted-foreground">
                {result.detectedContext}
              </p>
            )}
            {result.situationSummary && (
              <p data-no-translate dir="auto" className="text-start text-sm leading-6 text-muted-foreground">
                {result.situationSummary}
              </p>
            )}
          </div>

          <ul className="space-y-3">
            {result.translations.map((t, idx) => (
              <li
                key={idx}
                className={cn(
                  "flex items-start justify-between gap-3 rounded-[28px] p-5",
                  t.isPreferred ? "bg-card" : "border border-border",
                )}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  {t.isPreferred && (
                    <span className="mb-1 inline-block rounded-md bg-accent px-2 py-0.5 text-xs font-semibold leading-5 text-accent-foreground">
                      الخيار الأفضل
                    </span>
                  )}
                  {/* The English: the thing being learned. */}
                  <p data-no-translate>
                    <bdi lang="en" className="font-english text-2xl font-semibold leading-snug">
                      {t.english}
                    </bdi>
                  </p>
                  <div data-no-translate className="space-y-1">
                    <p className="text-base leading-7">{t.arabic}</p>
                    {/* How to pronounce it, in Arabic letters. */}
                    {t.phonetic_ar && <p className="text-sm leading-6 text-muted-foreground">{t.phonetic_ar}</p>}
                    {t.context && (
                      <p dir="auto" className="text-start text-[13px] leading-5 text-muted-foreground">
                        {t.context}
                      </p>
                    )}
                  </div>
                  <NaturalnessStars value={t.naturalness} />
                </div>
                {isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => void handleSavePhrase(t)}
                    disabled={savedPhrases.has(t.english)}
                    className={SAVE_KEY}
                    title={savedPhrases.has(t.english) ? "محفوظة" : "احفظ العبارة"}
                  >
                    {savedPhrases.has(t.english) ? <BookmarkCheck className="h-5 w-5" /> : <Bookmark className="h-5 w-5" />}
                  </button>
                )}
              </li>
            ))}
          </ul>

          {result.usageNotes_ar && (
            <div>
              <h3 className="text-[15px] font-semibold leading-6">ملاحظات الاستخدام</h3>
              <p data-no-translate dir="rtl" className="mt-1 text-sm leading-7">
                {result.usageNotes_ar}
              </p>
            </div>
          )}

          {result.vocabulary.length > 0 && (
            <div>
              <h3 className="text-[15px] font-semibold leading-6">تفكيك المفردات</h3>
              <ul className="mt-1 border-t border-border">
                {result.vocabulary.map((word, idx) => (
                  <li key={idx} className="flex min-h-14 items-center gap-3 border-b border-border">
                    <span data-no-translate dir="ltr" className="font-english text-lg font-semibold">
                      {word.english}
                    </span>
                    <span data-no-translate className="min-w-0 flex-1 text-sm leading-6 text-muted-foreground">
                      {word.arabic}
                    </span>
                    {isAuthenticated && (
                      <button
                        type="button"
                        onClick={() => void handleSaveWord(word)}
                        disabled={savedWords.has(word.english)}
                        className={SAVE_KEY}
                        title={savedWords.has(word.english) ? "محفوظة" : "احفظ الكلمة"}
                      >
                        {savedWords.has(word.english) ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Button variant="outline" className="w-full" onClick={clear}>
            جرّب عبارة أخرى
          </Button>
        </section>
      )}
    </div>
  );
};

const SAVE_KEY =
  "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-success-ink";

export default HowDoISayMode;
