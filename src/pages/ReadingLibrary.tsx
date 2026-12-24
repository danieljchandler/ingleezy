import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { StoryShelf } from "@/components/reading/StoryShelf";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { supabase } from "@/integrations/supabase/client";
import { readingMinutes } from "@/lib/readingTime";
import { cn } from "@/lib/utils";
import { dialectName, difficultyName } from "@/lib/watch";

const LEVELS = ["beginner", "intermediate", "advanced"];

const useLibrary = () =>
  useQuery({
    queryKey: ["reading-library"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("authentic_stories")
        .select(
          "id, title, title_arabic, author, source_name, dialect, difficulty, duration_seconds, video_status, story_video_url, story_video_approved, body_english, created_at",
        )
        .eq("status", "published")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

/** One row of "all, or one of these". Drawn only when there is a choice to make. */
function Pills({ label, options, value, onPick }: {
  label: string;
  options: { key: string; label: string }[];
  value: string | null;
  onPick: (key: string | null) => void;
}) {
  if (options.length < 2) return null;
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      {[{ key: null, label: "الكل" }, ...options].map((option) => (
        <button
          key={option.key ?? "all"}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => onPick(option.key)}
          className={cn(
            "min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === option.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The reading library: published English texts to read at your own pace.
 *
 * The whole shelf is one query, so filtering never waits on the server, and a
 * filter is offered only for a level or a dialect some story actually has.
 */
const ReadingLibrary = () => {
  useDocumentTitle("مكتبة القراءة — Ingleezy");
  const [level, setLevel] = useState<string | null>(null);
  const [dialect, setDialect] = useState<string | null>(null);
  const { data: stories, isLoading, isError, refetch } = useLibrary();

  const levels = LEVELS.filter((l) => stories?.some((s) => s.difficulty?.toLowerCase() === l));
  const dialects = [...new Set((stories ?? []).map((s) => s.dialect).filter(Boolean))];
  const shown = useMemo(
    () =>
      (stories ?? []).filter(
        (s) => (!level || s.difficulty?.toLowerCase() === level) && (!dialect || s.dialect === dialect),
      ),
    [stories, level, dialect],
  );

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Reading library",
        summary: "The shelf of English texts the learner picks a story from.",
        content: shown.slice(0, 25).map((s) => `${s.title} (${s.difficulty})`).join("; "),
      }),
      [shown],
    ),
  );

  return (
    <AppShell wide>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="قراءة"
        title="مكتبة القراءة"
        word="Library"
        subtitle="نصوص إنجليزية حقيقية، ومعناها بلهجتك إلى جانبها"
      />
      {isLoading ? (
        <RowsLoading />
      ) : isError ? (
        <LoadFailed title="تعذّر تحميل المكتبة" onRetry={() => void refetch()} />
      ) : !stories?.length ? (
        <EmptyState title="لا توجد قصص بعد" body="عد قريباً، فسننشر نصوصاً إنجليزية أصلية" />
      ) : (
        <>
          <div className="mb-5 space-y-2 empty:hidden lg:flex lg:gap-8 lg:space-y-0">
            <Pills label="المستوى" options={levels.map((key) => ({ key, label: difficultyName(key) }))} value={level} onPick={setLevel} />
            <Pills label="اللهجة" options={dialects.map((key) => ({ key, label: dialectName(key) }))} value={dialect} onPick={setDialect} />
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title="لا شيء بهذا الاختيار"
              body="جرّب مستوى آخر أو لهجة أخرى."
              action={<Button onClick={() => { setLevel(null); setDialect(null); }}>اعرض الكل</Button>}
            />
          ) : (
            <StoryShelf
              linkTo={(id) => `/reading-library/${id}`}
              stories={shown.map((s) => ({
                id: s.id,
                title: s.title,
                titleArabic: s.title_arabic,
                detail: s.author || s.source_name ? (
                  <span dir="ltr" lang="en" className="font-english">{s.author || s.source_name}</span>
                ) : undefined,
                difficulty: s.difficulty,
                dialect: s.dialect,
                minutes: readingMinutes(s.body_english) ?? (s.duration_seconds ? Math.max(1, Math.round(s.duration_seconds / 60)) : null),
                audio: s.video_status === "ready",
                // An unapproved picture never reaches the learner's list.
                cover: s.story_video_approved ? s.story_video_url : null,
              }))}
            />
          )}
        </>
      )}
    </AppShell>
  );
};

export default ReadingLibrary;
