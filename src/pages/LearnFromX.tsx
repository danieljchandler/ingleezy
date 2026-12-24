import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { PageCorner } from "@/components/shell/PageCorner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { supabase } from "@/integrations/supabase/client";
import { LineByLineTranscript } from "@/components/transcript/LineByLineTranscript";
import { useAuth } from "@/hooks/useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { Check, Loader2, Plus, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { chromeDir } from "@/lib/interfaceLanguage";
import type { TranscriptResult, VocabItem, GrammarPoint } from "@/types/transcript";
import { PAGE_HINTS } from "@/lib/pageHints";

/**
 * A post from X, read as English.
 *
 * The line's spoken text is `english` and `arabic` is the dialect scaffold
 * beneath it — the convention in src/types/transcript.ts — so a line with no
 * English is not a line this page can teach from and is dropped. Vocabulary is
 * keyed the same way round: `english` is the item being learned.
 */
function normalizeTranscriptResult(input: TranscriptResult): TranscriptResult {
  const safeLines = Array.isArray(input.lines) ? input.lines : [];
  const safeVocab = Array.isArray(input.vocabulary) ? input.vocabulary : [];
  const safeGrammar = Array.isArray(input.grammarPoints) ? input.grammarPoints : [];

  return {
    rawTranscriptArabic: String(input.rawTranscriptArabic ?? ""),
    culturalContext: input.culturalContext === undefined ? undefined : String(input.culturalContext),
    dialect: input.dialect,
    vocabulary: safeVocab
      .filter((v) => v && typeof v === "object")
      .map((v) => ({
        english: String((v as VocabItem).english ?? ""),
        arabic: String((v as VocabItem).arabic ?? ""),
      }))
      .filter((v) => v.english.length > 0),
    grammarPoints: safeGrammar
      .filter((g) => g && typeof g === "object")
      .map((g) => ({
        title: String((g as GrammarPoint).title ?? ""),
        explanation: String((g as GrammarPoint).explanation ?? ""),
        examples: Array.isArray((g as GrammarPoint).examples)
          ? (g as GrammarPoint).examples!.map(String)
          : undefined,
      }))
      .filter((g) => g.title.length > 0),
    lines: safeLines
      .filter((l) => l && typeof l === "object")
      .map((l, idx) => {
        const line = l as TranscriptResult["lines"][number];
        const tokens = Array.isArray(line.tokens) ? line.tokens : [];
        const arabic = String(line.arabic ?? "");
        return {
          id: typeof line.id === "string" && line.id ? line.id : `line-${idx}`,
          english: String(line.english ?? ""),
          arabic,
          // The scaffold doubles as the line's translation for the components
          // that predate the English path.
          translation: String(line.translation ?? arabic),
          fusha: line.fusha ? String(line.fusha) : undefined,
          literal: line.literal ? String(line.literal) : undefined,
          tokens: tokens
            .filter((t) => t && typeof t === "object")
            .map((t, tIdx) => ({
              id: typeof t.id === "string" && t.id ? t.id : `tok-${idx}-${tIdx}`,
              surface: String(t.surface ?? ""),
              standard: t.standard ? String(t.standard) : undefined,
              gloss: t.gloss ? String(t.gloss) : undefined,
            }))
            .filter((t) => t.surface.length > 0),
        };
      })
      .filter((l) => (l.english ?? "").length > 0),
  };
}

const GENERIC_FAILURE = "تحقّق من الاتصال وحاول مرة أخرى.";

/** Extracts the real error message from a supabase.functions.invoke error.
 *  The SDK wraps non-2xx responses in FunctionsHttpError whose `.message` is
 *  always the generic "Edge Function returned a non-2xx status code".
 *  The actual JSON body (with our own `error` field) lives in `.context`. */
async function readInvokeError(err: unknown): Promise<string> {
  if (!err || typeof err !== "object") return String(err);
  const context = (err as { context?: Response }).context;
  if (context) {
    try {
      const body = await context.clone().json();
      if (body?.error) return body.error;
      if (body?.message) return body.message;
    } catch { /* ignore parse failure */ }
  }
  // The SDK's own message is English about status codes: nothing to tell a learner.
  return GENERIC_FAILURE;
}

const LearnFromX = () => {
  const { isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const addUserVocabulary = useAddUserVocabulary();

  // The Add page opens this with the pasted post in ?url=, so it is waiting in
  // the field rather than lost on the way here.
  const [searchParams] = useSearchParams();
  const [urlInput, setUrlInput] = useState(() => searchParams.get("url") ?? "");
  const [isScraping, setIsScraping] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [extractedText, setExtractedText] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ title: string; body: string } | null>(null);
  const [result, setResult] = useState<TranscriptResult | null>(null);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());

  const vocabulary = result?.vocabulary ?? [];
  const grammarPoints = result?.grammarPoints ?? [];
  const culturalContext = result?.culturalContext;
  const lines = result?.lines ?? [];

  const handleAnalyze = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;

    // Validate it looks like an X/Twitter URL
    const isXUrl = /^https?:\/\/(x\.com|twitter\.com)\/.+\/status\/\d+/i.test(trimmed);
    if (!isXUrl) {
      setFailure({ title: "رابط غير صالح", body: "الصق رابط منشور من X، مثل https://x.com/username/status/123" });
      return;
    }

    setFailure(null);
    setResult(null);
    setExtractedText(null);
    setIsScraping(true);
    let scraped = false;

    try {
      // Step 1: Scrape the post text
      const { data: scrapeData, error: scrapeError } = await supabase.functions.invoke("scrape-x-post", {
        body: { url: trimmed },
      });

      if (scrapeError) throw new Error(await readInvokeError(scrapeError));
      if (!scrapeData?.success) throw new Error(scrapeData?.error ?? "تعذّر استخراج نص المنشور");

      const text: string = scrapeData.text;
      setExtractedText(text);
      scraped = true;
      setIsScraping(false);
      setIsAnalyzing(true);

      // Step 2: break the English down, scaffolded in the learner's dialect
      const { data: analyzeData, error: analyzeError } = await supabase.functions.invoke("analyze-english-text", {
        body: { text, dialect: activeDialect },
      });

      if (analyzeError) throw new Error(await readInvokeError(analyzeError));
      if (!analyzeData?.success || !analyzeData.result) throw new Error(analyzeData?.error ?? "فشل التحليل");

      const normalized = normalizeTranscriptResult(analyzeData.result);
      setResult(normalized);

    } catch (err) {
      console.error("Error:", err);
      setFailure({
        title: scraped ? "تعذّر تحليل المنشور" : "تعذّر جلب المنشور",
        body: err instanceof Error ? err.message : GENERIC_FAILURE,
      });
    } finally {
      setIsScraping(false);
      setIsAnalyzing(false);
    }
  };

  const handleSaveWord = async (vocab: VocabItem) => {
    if (!isAuthenticated) {
      toast.error("سجّل دخولك لتحفظ الكلمات");
      return;
    }
    // Keyed lowercase to match TappableEnglishText, which is the other way
    // into this handler — otherwise a word saved from the transcript would
    // still show as unsaved in the vocabulary list.
    const key = vocab.english.toLowerCase();
    if (savedWords.has(key)) return;

    // Match to a line for sentence context.
    const matchedLine = lines.find((l) =>
      (l.english ?? "").toLowerCase().includes(key),
    );

    try {
      await addUserVocabulary.mutateAsync({
        // word_english is the English being learned; word_arabic its gloss.
        word_english: vocab.english,
        word_arabic: vocab.arabic,
        source: "x_post",
        sentence_text: vocab.sentenceText ?? matchedLine?.arabic,
        sentence_english: vocab.sentenceEnglish ?? matchedLine?.english,
      });
      setSavedWords((prev) => new Set([...prev, key]));
      toast.success(`حُفظت "${vocab.english}"`);
    } catch {
      toast.error("تعذّر حفظ الكلمة");
    }
  };

  const isLoading = isScraping || isAnalyzing;

  const hasNotes = grammarPoints.length > 0 || Boolean(culturalContext);

  return (
    <AppShell>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        title="تعلّم من منشور X"
        word="Posts"
        section="قراءة"
        hint={PAGE_HINTS["learn-from-x"]}
        subtitle="الصق رابط منشور إنجليزي ونحلّله لك"
      />

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isLoading) void handleAnalyze();
        }}
      >
        <Input
          placeholder="https://x.com/username/status/..."
          aria-label="رابط المنشور"
          value={urlInput}
          onChange={(e) => {
            setUrlInput(e.target.value);
            setFailure(null);
          }}
          disabled={isLoading}
          inputMode="url"
          className="min-w-0 flex-1"
          dir="ltr"
        />
        <Button type="submit" disabled={!urlInput.trim() || isLoading} className="shrink-0">
          {isLoading ? <Loader2 className="animate-spin" aria-label="جارٍ التحليل" /> : "حلّل"}
        </Button>
      </form>

      {isScraping && (
        <p role="status" className="mt-4 text-[15px] leading-7 text-muted-foreground">جارٍ جلب المنشور…</p>
      )}
      {isAnalyzing && extractedText && (
        <div className="mt-6 space-y-4">
          {/* The post itself — English, so it reads left to right. */}
          <p dir="ltr" lang="en" data-no-translate className="whitespace-pre-line font-english text-lg leading-8">
            {extractedText}
          </p>
          <LoadingPanel task="analyze" variant="inline" size="sm" />
        </div>
      )}

      {failure && !isLoading && (
        <div role="alert" className="mt-6 rounded-3xl bg-card p-5">
          <p className="flex items-center gap-2 font-semibold">
            <X className="h-5 w-5 shrink-0 text-destructive" aria-hidden />
            {failure.title}
          </p>
          <p dir="auto" className="mt-1 text-[15px] leading-7 text-muted-foreground [overflow-wrap:anywhere]">{failure.body}</p>
        </div>
      )}

      {result && (
        <Tabs dir={chromeDir()} defaultValue="transcript" className="mt-6 space-y-4">
          <TabsList className="w-full">
            <TabsTrigger value="transcript" className="flex-1">{`المنشور ${lines.length}`}</TabsTrigger>
            <TabsTrigger value="vocabulary" className="flex-1">{`المفردات ${vocabulary.length}`}</TabsTrigger>
            {hasNotes && <TabsTrigger value="grammar" className="flex-1">ملاحظات</TabsTrigger>}
          </TabsList>

          <TabsContent value="transcript">
            {lines.length === 0 ? (
              <EmptyState variant="inline" title="لم نجد جملاً إنجليزية في هذا المنشور" body="جرّب منشوراً فيه نص إنجليزي أكثر." />
            ) : (
              <ErrorBoundary name="LineByLineTranscript">
                <LineByLineTranscript
                  lines={lines}
                  onSaveToMyWords={isAuthenticated ? handleSaveWord : undefined}
                  savedWords={savedWords}
                />
              </ErrorBoundary>
            )}
          </TabsContent>

          <TabsContent value="vocabulary">
            {vocabulary.length === 0 ? (
              <EmptyState variant="inline" title="لم تظهر مفردات" />
            ) : (
              <ul className="border-t border-foreground/70">
                {vocabulary.map((vocab) => {
                  const saved = savedWords.has(vocab.english.toLowerCase());
                  return (
                    <li key={vocab.english} className="flex min-h-16 items-center gap-3 border-b border-border py-2">
                      <div data-no-translate className="min-w-0 flex-1">
                        {/* English leads — it is the word being learned. */}
                        <span className="block text-lg font-semibold leading-7"><span lang="en" className="font-english">{vocab.english}</span></span>
                        <span dir="rtl" lang="ar" className="block font-arabic text-[15px] leading-7 text-muted-foreground">
                          {vocab.arabic}
                        </span>
                      </div>
                      {isAuthenticated && (
                        <Button
                          variant="secondary"
                          size="icon"
                          className="shrink-0 rounded-full"
                          onClick={() => handleSaveWord(vocab)}
                          disabled={saved || addUserVocabulary.isPending}
                          aria-label={saved ? "محفوظة" : "احفظ الكلمة"}
                        >
                          {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </TabsContent>

          {hasNotes && (
            <TabsContent value="grammar" className="space-y-6">
              {culturalContext && (
                <section>
                  <h2 className="font-sans text-lg font-semibold leading-7">السياق الثقافي</h2>
                  <p data-no-translate dir="auto" className="mt-1 text-[15px] leading-7">{culturalContext}</p>
                </section>
              )}
              {grammarPoints.map((gp, i) => (
                <section key={i} data-no-translate className="border-t border-border pt-4">
                  <h2 dir="auto" className="font-sans text-lg font-semibold leading-7">{gp.title}</h2>
                  <p dir="auto" className="mt-1 text-[15px] leading-7 text-muted-foreground">{gp.explanation}</p>
                  {gp.examples && gp.examples.length > 0 && (
                    <ul dir="ltr" lang="en" className="mt-2 space-y-1 font-english text-[15px] leading-7">
                      {gp.examples.map((ex, j) => <li key={j}>{ex}</li>)}
                    </ul>
                  )}
                </section>
              ))}
            </TabsContent>
          )}
        </Tabs>
      )}

      {!result && !isLoading && !failure && (
        <p className="mt-4 text-[13px] leading-6 text-muted-foreground">
          انسخ الرابط من زر المشاركة في X. تصلح المنشورات الإنجليزية النصية أكثر من غيرها.
        </p>
      )}
    </AppShell>
  );
};

export default LearnFromX;
