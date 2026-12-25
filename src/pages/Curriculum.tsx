import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { BandTile } from "@/components/caption";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { ChevronOpen } from "@/components/shared/DirectionalIcon";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { useLessonProgress } from "@/hooks/useLessonProgress";
import { useAllLessons } from "@/hooks/useLessons";
import { useStages } from "@/hooks/useStages";
import { useUserLevel } from "@/hooks/useUserLevel";
import { coursePlace, findNextUpLessonId, indexProgress, lessonPathState, pathStart, stageCompletion, startStageFor } from "@/lib/lessonPath";
import { cn } from "@/lib/utils";

/**
 * The course: three stages of ten lessons, and one lesson to do next.
 *
 * Nothing is locked. A learner who has taken the placement test is pointed at
 * the stage for their level, and the lessons before it stay open for anyone who
 * wants them. A lesson made in the admin sits in its stage like any other.
 */
const Curriculum = () => {
  const stages = useStages();
  const lessonsQuery = useAllLessons();
  const { data: progressRows } = useLessonProgress();
  const { placementLevel } = useUserLevel();

  const progress = useMemo(() => indexProgress(progressRows ?? []), [progressRows]);
  const lessons = useMemo(
    () => coursePlace(lessonsQuery.data ?? [], stages.data ?? []),
    [lessonsQuery.data, stages.data],
  );

  const startAt = useMemo(() => {
    const stage = stages.data?.find((s) => s.stage_number === startStageFor(placementLevel));
    return pathStart(lessons, progress, lessons.find((l) => l.stage_id === stage?.id)?.display_order);
  }, [stages.data, lessons, progress, placementLevel]);
  const nextUpId = findNextUpLessonId(lessons, progress, startAt);
  const nextUp = lessons.find((l) => l.id === nextUpId);

  if (stages.isLoading || lessonsQuery.isLoading) {
    return (
      <AppShell>
        <RowsLoading rows={6} />
      </AppShell>
    );
  }

  const failed = stages.isError || lessonsQuery.isError;

  return (
    <AppShell>
      <PageHeader title="مسار التعلّم" word="Path" section="تعلّم" subtitle="ثلاثون موقفاً من الحياة، من أول سلام إلى مقابلة العمل." />

      {failed && (
        <LoadFailed
          title="تعذّر تحميل المسار"
          onRetry={() => {
            void stages.refetch();
            void lessonsQuery.refetch();
          }}
        />
      )}
      {!failed && lessons.length === 0 && <EmptyState title="لا توجد دروس بعد" body="ستظهر الدروس هنا عند نشرها." />}

      {nextUp && (
        <BandTile
          className="mb-8"
          to={`/learn/${nextUp.id}`}
          title={progress.has(nextUp.id) ? "تابع الدرس" : progress.size > 0 ? "الدرس التالي" : "ابدأ من هنا"}
          subtitle={<span data-no-translate>{nextUp.name_arabic || nextUp.name}</span>}
          word={nextUp.name}
          wordArabic={nextUp.name_arabic || nextUp.name}
        />
      )}

      {(stages.data ?? []).map((stage) => {
        const stageLessons = lessons.filter((l) => l.stage_id === stage.id);
        if (stageLessons.length === 0) return null;
        const completion = stageCompletion(stageLessons, progress);
        return (
          <section key={stage.id} aria-labelledby={`stage-${stage.id}`} className="mb-10">
            <div className="flex items-baseline justify-between gap-3 border-b border-foreground/70 pb-1.5">
              <h2 id={`stage-${stage.id}`} data-no-translate dir="auto" className="font-sans text-lg font-semibold leading-7">
                {stage.name_arabic || stage.name}
              </h2>
              <span className="flex shrink-0 gap-3 text-[13px] tabular-nums text-muted-foreground">
                {stage.cefr_level && <span dir="ltr">{stage.cefr_level}</span>}
                <span dir="ltr">{completion.completed}/{completion.total}</span>
              </span>
            </div>
            <ol>
              {stageLessons.map((lesson, i) => {
                const state = lessonPathState(lesson, progress, nextUpId);
                const status =
                  state.status === "completed"
                    ? state.bestScore !== null
                      ? `اكتمل · أفضل نتيجة ${Math.round(state.bestScore)}%`
                      : "اكتمل"
                    : state.status === "in_progress"
                      ? `أنجزت ${state.percentComplete}%`
                      : lesson.duration_minutes
                        ? `${lesson.duration_minutes} دقيقة`
                        : "لم يبدأ";
                return (
                  <li key={lesson.id} className="border-b border-border">
                    <Link
                      to={`/learn/${lesson.id}`}
                      className="flex min-h-[72px] items-center gap-3 py-2.5 transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-semibold tabular-nums",
                          state.isNextUp ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {state.status === "completed" ? <Check className="h-5 w-5 text-success" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span data-no-translate lang="en" className="block font-english text-[17px] font-semibold leading-7">
                          {lesson.name}
                        </span>
                        <span className="block text-[13px] leading-5 text-muted-foreground">
                          {lesson.name_arabic && <span data-no-translate>{`${lesson.name_arabic} · `}</span>}
                          <span>{status}</span>
                        </span>
                        {lesson.unlock_condition && (
                          <span data-no-translate dir="auto" className="block text-[13px] leading-5 text-muted-foreground">{lesson.unlock_condition}</span>
                        )}
                      </span>
                      <ChevronOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </AppShell>
  );
};

export default Curriculum;
