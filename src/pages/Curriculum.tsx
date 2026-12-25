import { useMemo } from "react";
import { Link, Navigate } from "react-router-dom";
import { EmptyState } from "@/components/layout/EmptyState";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { useStages } from "@/hooks/useStages";
import { useAllLessons } from "@/hooks/useLessons";
import { useLessonProgress } from "@/hooks/useLessonProgress";
import { useDialect } from "@/contexts/DialectContext";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import {
  findNextUpLessonId,
  indexProgress,
  lessonPathState,
  stageCompletion,
  type PathLesson,
} from "@/lib/lessonPath";
import { arCount } from "@/lib/strings";
import { dialectName } from "@/lib/watch";
import { Check } from "lucide-react";
import { ChevronOpen } from "@/components/shared/DirectionalIcon";

const WORDS = { one: "كلمة واحدة", two: "كلمتان", few: "كلمات", many: "كلمة" };

/**
 * The curriculum path.
 *
 * This route did not exist. `useStages` and `useLessons` were referenced only by
 * admin pages, nothing linked to `/learn/:lessonId`, and LearnHub's "Lessons —
 * your personalized path at your level" tile pointed at `/learn`, which with no
 * lesson id serves a shuffled batch of five unseen words. The stages, the CEFR
 * progression and the lessons all existed in the database and were invisible.
 *
 * Gating is deliberately soft. `lessons.unlock_condition` is a free-text column
 * imported from a spreadsheet ("Complete 80% of the quiz", "After lesson 3") —
 * not a machine-readable rule. Hard-locking on arbitrary English would be
 * fragile and would strand learners, so the condition is shown as guidance,
 * exactly one lesson is marked "Next up", and anything can be opened.
 */
const Curriculum = () => {
  const { activeDialect } = useDialect();
  const { isAdmin, loading: adminLoading } = useAdminAuth();
  const { data: stages, isLoading: stagesLoading } = useStages();
  const { data: lessons, isLoading: lessonsLoading } = useAllLessons();
  const { data: progressRows } = useLessonProgress();

  const progress = useMemo(() => indexProgress(progressRows ?? []), [progressRows]);

  // Lessons carry stage_id; useLessons maps to a display shape, so group here.
  const lessonsByStage = useMemo(() => {
    const map = new Map<string, typeof lessons>();
    for (const lesson of lessons ?? []) {
      const stageId = lesson.stage_id ?? "unstaged";
      const bucket = map.get(stageId);
      if (bucket) bucket.push(lesson);
      else map.set(stageId, [lesson]);
    }
    return map;
  }, [lessons]);

  const pathLessons: PathLesson[] = useMemo(
    () => (lessons ?? []).map((l) => ({ id: l.id, display_order: l.display_order })),
    [lessons],
  );

  const nextUpId = useMemo(
    () => findNextUpLessonId(pathLessons, progress),
    [pathLessons, progress],
  );

  const isLoading = stagesLoading || lessonsLoading;

  // D4: no English curriculum exists yet — redirect non-admin learners to
  // /library while keeping the route intact for admins.
  if (adminLoading) {
    return (
      <AppShell>
        <RowsLoading rows={6} />
      </AppShell>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/library" replace />;
  }

  if (isLoading) {
    return (
      <AppShell>
        <RowsLoading rows={6} />
      </AppShell>
    );
  }

  const hasLessons = (lessons?.length ?? 0) > 0;

  return (
    <AppShell>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        title="المنهج"
        word="Course"
        section="دروس"
        meta={dialectName(activeDialect)}
        subtitle="مسارك مرحلة مرحلة."
      />

      {!hasLessons && (
        <EmptyState
          title={`لا توجد دروس بعد (${dialectName(activeDialect)})`}
          body="جرّب لهجة أخرى من مبدّل اللهجات في الرئيسية."
        />
      )}

      {(stages ?? []).map((stage) => {
        const stageLessons = lessonsByStage.get(stage.id) ?? [];
        if (stageLessons.length === 0) return null;

        const stagePath: PathLesson[] = stageLessons.map((l) => ({
          id: l.id,
          display_order: l.display_order,
        }));
        const completion = stageCompletion(stagePath, progress);

        return (
          <section key={stage.id} className="mb-10">
            <div className="flex items-baseline justify-between gap-3 border-b border-foreground/70 pb-1.5">
              <h2 data-no-translate dir="auto" className="font-sans text-lg font-semibold leading-7">{stage.name}</h2>
              <span className="flex shrink-0 gap-3 text-[13px] tabular-nums text-muted-foreground">
                {stage.cefr_level && <span>{stage.cefr_level}</span>}
                <span dir="ltr">{completion.completed}/{completion.total}</span>
              </span>
            </div>

            <ul>
              {stageLessons
                .slice()
                .sort((a, b) => a.display_order - b.display_order)
                .map((lesson) => {
                  const state = lessonPathState(
                    { id: lesson.id, display_order: lesson.display_order },
                    progress,
                    nextUpId,
                  );
                  const status =
                    state.status === "completed"
                      ? state.bestScore !== null
                        ? `اكتمل · أفضل نتيجة ${Math.round(state.bestScore)}%`
                        : "اكتمل"
                      : state.status === "in_progress"
                        ? `أنجزت ${state.percentComplete}%`
                        : lesson.word_count
                          ? arCount(lesson.word_count, WORDS)
                          : "لم يبدأ";

                  return (
                    <li key={lesson.id} className="border-b border-border">
                      <Link
                        to={`/learn/${lesson.id}`}
                        className="flex min-h-16 items-center gap-3 py-2 transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="min-w-0 flex-1">
                          <span data-no-translate className="block text-[17px] font-semibold leading-7"><bdi>{lesson.name}</bdi></span>
                          <span className="block text-[13px] leading-5 text-muted-foreground">
                            {status}
                            {state.status === "not_started" && lesson.unlock_condition && (
                              <span data-no-translate>{` · ${lesson.unlock_condition}`}</span>
                            )}
                          </span>
                        </span>
                        {state.isNextUp && (
                          <span className="shrink-0 rounded-full bg-accent px-3 py-0.5 text-[13px] font-semibold text-accent-foreground">
                            التالي
                          </span>
                        )}
                        {state.status === "completed" ? (
                          <Check className="h-5 w-5 shrink-0 text-success" aria-hidden />
                        ) : (
                          <ChevronOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </section>
        );
      })}
    </AppShell>
  );
};

export default Curriculum;
