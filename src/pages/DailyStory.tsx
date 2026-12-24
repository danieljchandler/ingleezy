import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { ReaderTools } from "@/components/shared/ReaderTools";
import { SentenceReader } from "@/components/shared/SentenceReader";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { useDailyStory, useGenerateDailyStory } from "@/hooks/useDailyStory";
import { useDisplayPrefs } from "@/hooks/useDisplayPrefs";
import { useSaveTappedWord } from "@/hooks/useSaveTappedWord";
import { arCount } from "@/lib/strings";
import { markTaskCompletedToday, isTaskCompletedToday } from "@/lib/todayCompletion";
import { dialectName } from "@/lib/watch";

/** A story written today from the learner's own words, read a line at a time. */
const DailyStoryPage = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { data: story, isLoading, isError, refetch } = useDailyStory();
  const generate = useGenerateDailyStory();
  const { prefs } = useDisplayPrefs();
  // Starts from the learner's setting; the switch changes it for this story only.
  const [showArabic, setShowArabic] = useState(prefs?.showEnglish ?? false);
  const saveWord = useSaveTappedWord("daily-story");

  // Auto-trigger generation on first visit if none exists
  useEffect(() => {
    if (!authLoading && user && !isLoading && !isError && !story && !generate.isPending && !generate.isError) {
      generate.mutate(undefined);
    }
  }, [authLoading, user, isLoading, isError, story, generate]);

  // Mark task complete when story is shown
  useEffect(() => {
    if (story && !isTaskCompletedToday("daily-story")) {
      markTaskCompletedToday("daily-story");
    }
  }, [story]);

  /**
   * The story, one ENGLISH sentence to a card, its Arabic scaffold behind a
   * reveal. Newer stories carry an authored `sentences` array; a story whose
   * split was discarded falls back to splitting body_english on sentence
   * punctuation, with the whole-story Arabic block below covering the
   * scaffold.
   */
  const lines = useMemo<Array<{ english: string; arabic?: string; literal?: string }>>(() => {
    if (!story) return [];
    if (story.sentences && story.sentences.length > 0) {
      return (story.sentences as Array<{ english?: string; arabic?: string; literal?: string }>)
        .filter((sentence) => typeof sentence.english === "string" && sentence.english.trim())
        .map((sentence) => ({
          english: sentence.english as string,
          arabic: sentence.arabic,
          literal: sentence.literal,
        }));
    }
    const body = story.body_english ?? "";
    return body
      .split(/(?<=[.!?])\s+/)
      .map((english) => english.trim())
      .filter(Boolean)
      .map((english) => ({ english }));
  }, [story]);

  const perSentenceArabic = lines.some((l) => l.arabic || l.literal);

  usePageAiContext(
    useMemo(
      () =>
        story
          ? {
              kind: "story" as const,
              title: story.title,
              summary: "Reading today's story, written from words the learner knows plus a few new ones.",
              content: story.body_english ?? undefined,
            }
          : null,
      [story],
    ),
  );

  const header = (
    <>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="قراءة"
        title="قصة اليوم"
        word="Story"
        wordArabic="قصة"
        meta={story ? dialectName(story.dialect) : undefined}
        subtitle="قصة قصيرة من كلمات تعرفها، ومعها كلمات جديدة قليلة"
        className="mb-3"
      />
    </>
  );

  if (!authLoading && !user) {
    return (
      <AppShell>
        {header}
        <EmptyState title="سجّل دخولك لتقرأ قصة اليوم" action={<Button onClick={() => navigate("/auth")}>سجّل الدخول</Button>} />
      </AppShell>
    );
  }

  const errMessage = generate.error instanceof Error ? generate.error.message : "";
  const notEnough = errMessage.toLowerCase().includes("vocab");

  return (
    <AppShell>
      {header}

      {!story &&
        (generate.isPending ? (
          <LoadingPanel task="story" variant="inline" />
        ) : isError ? (
          <LoadFailed title="تعذّر تحميل قصة اليوم" onRetry={() => void refetch()} />
        ) : generate.isError ? (
          notEnough ? (
            <EmptyState
              title="تحتاج إلى كلمات أكثر"
              body="أضف بعض الكلمات إلى «كلماتي» لتفتح قصة اليوم."
              action={<Button onClick={() => navigate("/my-words")}>اذهب إلى كلماتي</Button>}
            />
          ) : (
            <LoadFailed title="تعذّرت كتابة قصة اليوم" onRetry={() => generate.mutate(undefined)} />
          )
        ) : (
          <RowsLoading />
        ))}

      {story && (
        <article>
          <h2 data-no-translate dir="auto" className="font-english text-2xl font-bold leading-9 text-foreground">
            {story.title}
          </h2>
          <ReaderTools arabic={showArabic} onArabic={setShowArabic} className="mt-2">
            {story.new_words?.length > 0 && (
              <span className="text-[13px] text-muted-foreground">
                {arCount(story.new_words.length, {
                  one: "كلمة جديدة واحدة",
                  two: "كلمتان جديدتان",
                  few: "كلمات جديدة",
                  many: "كلمة جديدة",
                })}
              </span>
            )}
          </ReaderTools>

          <SentenceReader
            body=""
            sentences={lines}
            source="daily-story"
            revealByDefault={showArabic}
            onSaveWord={saveWord}
          />

          {/* Whole-story scaffold fallback: a story whose sentence split was
              discarded still shows its Arabic below, so nothing is lost. */}
          {!perSentenceArabic && showArabic && story.body_arabic && (
            <p dir="rtl" lang="ar" data-no-translate className="border-t border-border pt-3 font-arabic text-base leading-8 text-muted-foreground">
              {story.body_arabic}
            </p>
          )}

          {story.new_words?.length > 0 && (
            <section className="mt-4 border-t border-foreground/70 pt-3">
              <h3 className="font-sans text-lg font-semibold leading-7">كلمات جديدة</h3>
              <p dir="ltr" lang="en" className="mt-1 flex flex-wrap gap-2 text-lg font-semibold">
                {story.new_words.map((w) => (
                  <span key={w} className="rounded-full bg-card px-4 py-1.5">
                    <TappableEnglishText text={w} source="daily-story" onSaveWord={saveWord} />
                  </span>
                ))}
              </p>
            </section>
          )}

          <Button
            variant="outline"
            className="mt-6 w-full"
            onClick={() =>
              generate.mutate({ force: true }, {
                onSuccess: () => toast.success("كُتبت قصة جديدة"),
                onError: () => toast.error("تعذّرت كتابة قصة جديدة"),
              })
            }
            disabled={generate.isPending}
          >
            {generate.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            اكتب قصة أخرى
          </Button>
        </article>
      )}
    </AppShell>
  );
};

export default DailyStoryPage;
