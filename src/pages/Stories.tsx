import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { StoryShelf } from "@/components/reading/StoryShelf";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { PageCorner } from "@/components/shell/PageCorner";
import { usePublishedStories } from "@/hooks/useInteractiveStories";
import { PAGE_HINTS } from "@/lib/pageHints";

/** The branching stories: pick one, then choose how it goes. */
const Stories = () => {
  const { data: stories, isLoading, isError, refetch } = usePublishedStories();

  return (
    <AppShell wide>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="قراءة"
        title="قصص تفاعلية"
        word="Stories"
        hint={PAGE_HINTS["stories"]}
        subtitle="اقرأ مشهداً بعد مشهد، واختر كيف تكمل القصة"
      />
      {isLoading ? (
        <RowsLoading />
      ) : isError ? (
        <LoadFailed title="تعذّر تحميل القصص" onRetry={() => void refetch()} />
      ) : !stories?.length ? (
        <EmptyState title="لا توجد قصص بعد" body="عد إلينا قريباً!" />
      ) : (
        <StoryShelf
          linkTo={(id) => `/stories/${id}`}
          stories={stories.map((story) => ({
            id: story.id,
            title: story.title,
            titleArabic: story.title_arabic,
            detail: story.description_arabic || <span dir="auto">{story.description}</span>,
            difficulty: story.difficulty,
            dialect: story.dialect,
            cover: story.cover_image_url,
          }))}
        />
      )}
    </AppShell>
  );
};

export default Stories;
