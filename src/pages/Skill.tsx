import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { BandTile, WordRow } from "@/components/caption";
import { DailySoundGoalRing } from "@/components/sounds/DailySoundGoalRing";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAuth } from "@/hooks/useAuth";
import { useSRSStats } from "@/hooks/useSRSStats";
import { useSwipeSurfaces } from "@/hooks/useSwipeSurfaces";
import { ACTIVITY_GROUP_LABELS, SKILL_BY_ID, type Activity, type ActivityGroup } from "@/lib/surfaces";

/**
 * One skill, and everything in the app that trains it.
 *
 * The first activity is the one most people picking this skill want, so it is
 * the big block; the rest are a ruled list short enough to afford a line of
 * description each. Words & Grammar (`/skills/words`) is the same page with
 * two subheads, led by Review and its due count.
 */
const Skill = () => {
  const { skillId } = useParams<{ skillId: string }>();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { isAdmin } = useAdminAuth();
  const { data: srs } = useSRSStats();
  const swipe = useSwipeSurfaces({ onPrev: () => navigate("/library") });
  const due = srs?.totalDueNow ?? 0;

  const skill = skillId ? SKILL_BY_ID.get(skillId) : undefined;
  // An unknown skill is a mistyped URL, not a page.
  if (!skill) return <Navigate to="/library" replace />;

  const allowed = (a: Activity) =>
    a.requires === "admin" ? isAdmin : a.requires === "auth" ? isAuthenticated : true;
  const [primary, ...rest] = skill.activities.filter(allowed);

  const row = (a: Activity) => (
    <WordRow
      key={a.to}
      to={a.to}
      title={a.label}
      subtitle={a.description}
      word={a.word}
      note={
        a.alsoUnder && (
          <span className="flex gap-1">
            <span>أيضاً في</span>
            <span>{a.alsoUnder}</span>
          </span>
        )
      }
    />
  );

  return (
    <AppShell>
      <div {...swipe}>
        <PageHeader
          section={
            <Link to="/library" className="inline-flex items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
              <ChevronBack className="h-3.5 w-3.5" aria-hidden />
              تعلّم
            </Link>
          }
          title={skill.label}
          word={skill.word}
          subtitle={skill.description}
        />

        <BandTile
          size="lead"
          to={primary.to}
          title={primary.label}
          subtitle={primary.description}
          word={primary.word}
          badge={primary.to === "/review" && due > 0 ? <span>{`${due} مستحقة`}</span> : undefined}
        />

        {skill.id === "words" ? (
          (Object.keys(ACTIVITY_GROUP_LABELS) as ActivityGroup[]).map((group) => {
            const rows = rest.filter((a) => a.group === group);
            if (rows.length === 0) return null;
            return (
              <section key={group} aria-labelledby={`skill-group-${group}`} className="mt-7">
                <h2 id={`skill-group-${group}`} className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">
                  {ACTIVITY_GROUP_LABELS[group]}
                </h2>
                {rows.map(row)}
              </section>
            );
          })
        ) : (
          <div className="mt-4 border-t border-border">{rest.map(row)}</div>
        )}

        {/* Today's progress on the sounds trail, next to the practice it measures. */}
        {skill.id === "speak" && isAuthenticated && (
          <Link to="/sounds" className="mt-5 block no-underline" aria-label="أصوات اليوم">
            <DailySoundGoalRing className="w-full" />
          </Link>
        )}
      </div>
    </AppShell>
  );
};

export default Skill;
