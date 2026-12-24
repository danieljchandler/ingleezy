import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { ReaderTools } from "@/components/shared/ReaderTools";
import { SentenceReader } from "@/components/shared/SentenceReader";
import { PageCorner } from "@/components/shell/PageCorner";
import { ArticleQuiz } from "@/components/souq-news/ArticleQuiz";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useSaveTappedWord } from "@/hooks/useSaveTappedWord";
import { supabase } from "@/integrations/supabase/client";
import { PAGE_HINTS } from "@/lib/pageHints";
import { markTaskCompletedToday } from "@/lib/todayCompletion";
import { cn } from "@/lib/utils";

/**
 * Souq News, flipped: the day's news from the learner's own region, retold in
 * easy spoken ENGLISH, one sentence to a card, with a dialect-Arabic scaffold
 * behind a tap. Familiar events carrying unfamiliar language is the whole
 * trick — an Egyptian learner reading about Cairo in English already knows
 * half the story.
 */
interface SouqArticle {
  title_english: string;
  body_english: string;
  title_arabic: string;
  summary_arabic: string;
  source_url: string | null;
  published_at: string;
  sentences?: { english: string; arabic?: string; literal?: string }[];
  vocabulary?: { english: string; arabic: string }[];
}

const SouqNews = () => {
  const { activeDialect } = useDialect();
  const [expandedCards, setExpandedCards] = useState<Set<number>>(new Set());
  const saveWord = useSaveTappedWord("souq-news");

  const {
    data: articles,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["souq-news", activeDialect],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("souq-news", {
        body: { dialect: activeDialect },
      });
      if (error) throw error;
      if (data?.error) {
        if (data.error.includes("Rate limit")) toast.error(data.error);
        else if (data.error.includes("credits")) toast.error(data.error);
        else throw new Error(data.error);
        return [] as SouqArticle[];
      }
      return (data?.articles || []) as SouqArticle[];
    },
    staleTime: 1000 * 60 * 15,
    retry: 1,
  });

  const toggleCard = (i: number) => {
    setExpandedCards((prev) => {
      const next = new Set(prev);
      const opening = !next.has(i);
      if (opening) {
        next.add(i);
        // Reaching for the Arabic summary is the surest signal the page has
        // that the learner actually worked through the English above it.
        markTaskCompletedToday("souq");
      } else {
        next.delete(i);
      }
      return next;
    });
  };

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Souq News",
        summary: "Today's news from the learner's region, retold in easy English.",
        content: (articles ?? []).map((a) => `${a.title_english}: ${a.body_english}`).join("\n\n").slice(0, 3000),
      }),
      [articles],
    ),
  );

  return (
    <AppShell wide>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="قراءة"
        title="أخبار السوق"
        word="News"
        wordArabic="أخبار"
        hint={PAGE_HINTS["souq-news"]}
        subtitle="أخبار منطقتك اليوم، بإنجليزية سهلة"
        className="mb-3"
        action={
          <Button variant="ghost" size="icon" onClick={() => refetch()} disabled={isFetching} aria-label="حدّث الأخبار">
            <RefreshCw className={cn(isFetching && "animate-spin")} />
          </Button>
        }
      />

      {isLoading ? (
        <div role="status" aria-label="جارٍ التحميل" className="grid gap-10 lg:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <LoadFailed title="تعذّر تحميل الأخبار" onRetry={() => void refetch()} />
      ) : !articles?.length ? (
        <EmptyState title="لا توجد أخبار اليوم" body="عد إلينا لاحقاً!" />
      ) : (
        <>
          <ReaderTools className="mb-2">
            <p className="text-[13px] text-muted-foreground">المس أي كلمة لترى معناها</p>
          </ReaderTools>
          <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-12">
            {articles.map((article, i) => {
              const expanded = expandedCards.has(i);
              return (
                <article key={i} className="border-b border-border py-6 last:border-b-0">
                  {/* English headline — the reading task starts here. */}
                  <h2 dir="ltr" lang="en" data-no-translate className="font-english text-2xl font-bold leading-8 text-foreground">
                    {article.title_english}
                  </h2>

                  <SentenceReader
                    body={article.body_english}
                    sentences={article.sentences}
                    source="souq-news"
                    onSaveWord={saveWord}
                  />

                  {/* Key vocabulary the retelling introduced */}
                  {article.vocabulary && article.vocabulary.length > 0 && (
                    <dl data-no-translate className="mt-2 grid grid-cols-2 gap-x-6">
                      {article.vocabulary.map((v, vi) => (
                        <div key={vi} className="flex items-baseline justify-between gap-2 border-t border-border py-2">
                          <dt dir="ltr" lang="en" className="font-english text-[15px] font-semibold">{v.english}</dt>
                          <dd dir="rtl" lang="ar" className="font-arabic text-sm text-muted-foreground">{v.arabic}</dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {/* Arabic summary toggle — the whole-article scaffold */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleCard(i)}
                      aria-expanded={expanded}
                      className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-foreground"
                    >
                      <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} aria-hidden />
                      {expanded ? "أخفِ العربية" : "أظهر العربية"}
                    </button>
                    {article.source_url && (
                      <a
                        href={article.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        المصدر
                      </a>
                    )}
                  </div>

                  {expanded && (
                    <div dir="rtl" lang="ar" data-no-translate className="mb-3 rounded-2xl bg-muted p-4 font-arabic">
                      <p className="font-semibold leading-7 text-foreground">{article.title_arabic}</p>
                      <p className="text-sm leading-6 text-muted-foreground">{article.summary_arabic}</p>
                    </div>
                  )}

                  <div className="mt-2">
                    <ArticleQuiz article={article} />
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </AppShell>
  );
};

export default SouqNews;
