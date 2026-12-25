import { Link, useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { BandTile, SkillTile, WordRow } from "@/components/caption";
import { TodayStrip } from "@/components/today/TodayStrip";
import { useAuth } from "@/hooks/useAuth";
import { useSRSStats } from "@/hooks/useSRSStats";
import { useSwipeSurfaces } from "@/hooks/useSwipeSurfaces";
import { FOUNDATION, LEARNING_PATH, SKILLS } from "@/lib/surfaces";

/**
 * تعلّم: today first, then four skills, then what they are all built on.
 *
 * Each block is a different shape for a different kind of thing, so the eye
 * never compares unlike things: today is a strip with one next step, the four
 * skills are squares, words and grammar is one wide block (not a fifth skill),
 * and the rest is a short ruled list. Everything else is one tap down, on the
 * skill's own page.
 *
 * A backward (rightward) swipe returns to the clips feed at /.
 */
const Library = () => {
  const navigate = useNavigate();
  const swipe = useSwipeSurfaces({ onPrev: () => navigate("/") });
  const { isAuthenticated } = useAuth();
  const { data: srs } = useSRSStats();
  const due = srs?.totalDueNow ?? 0;

  return (
    <AppShell wide>
      <div {...swipe}>
        <PageHeader title="ماذا تريد أن تتعلّم؟" section="تعلّم" />

        <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-8">
          {isAuthenticated && (
            <div className="mb-5 lg:mb-0">
              <TodayStrip />
            </div>
          )}

          <div className={isAuthenticated ? undefined : "lg:col-span-2"}>
            <BandTile
              className="mb-3"
              to={LEARNING_PATH.to}
              title={LEARNING_PATH.label}
              subtitle="دروس بالترتيب، من أول سلام إلى مقابلة العمل"
              word={LEARNING_PATH.word}
              tone="light"
            />
            <h2 className="sr-only">المهارات</h2>
            <div className="grid grid-cols-2 gap-3">
              {SKILLS.map((skill, i) => (
                <SkillTile key={skill.id} to={skill.to} label={skill.label} word={skill.word} index={i} />
              ))}
            </div>

            <BandTile
              className="mt-3"
              to={FOUNDATION.to}
              title={FOUNDATION.label}
              subtitle="مراجعة وعبارات وألعاب وقواعد"
              word={FOUNDATION.word}
              tone="red"
              badge={due > 0 ? <span>{`${due} مستحقة`}</span> : undefined}
            />

            <div className="mt-4 border-t border-border">
              <WordRow to="/" title="مقاطع لك" subtitle="إنجليزية حقيقية، مقطعاً بعد مقطع" word="Watch" />
              <WordRow to="/placement" title="اعرف مستواك" subtitle="اختبار قصير يحدّد من أين تبدأ" word="Level" />
              {isAuthenticated && (
                <WordRow
                  to="/add"
                  title="أضِف مقطعك"
                  subtitle="الصق رابطاً، أو ارفع درساً مع معلّمك، أو نصاً"
                  word="Add"
                />
              )}
            </div>

            {!isAuthenticated && (
              <p className="mt-6 text-center text-sm text-muted-foreground">
                <Link to="/auth" className="font-semibold text-foreground underline underline-offset-4">
                  سجّل الدخول لتحفظ كلماتك وتقدّمك
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default Library;
