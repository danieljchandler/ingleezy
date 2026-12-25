import { Check, Lock, Volume2, VolumeX } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { BandTile, WordRow } from "@/components/caption";
import { LoadError } from "@/components/discover/LoadError";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChevronOpen } from "@/components/shared/DirectionalIcon";
import { PageCorner } from "@/components/shell/PageCorner";
import { MilestoneBanner } from "@/components/sounds/MilestoneBanner";
import { Skeleton } from "@/components/ui/skeleton";
import { CHECKPOINT_INDICES, ENGLISH_SOUNDS, SOUND_STEPS, SOUNDS_NOT_IN_ARABIC } from "@/data/englishSounds";
import { useCheckpointProgress, useSoundProgress } from "@/hooks/useSoundProgress";
import { tapFeedback } from "@/lib/tapFeedback";
import { useSoundPref } from "@/lib/uiPrefs";
import { cn } from "@/lib/utils";

/** The sounds each checkpoint closes, in order. */
const GROUPS = CHECKPOINT_INDICES.map((last, i) => ({
  checkpoint: i,
  last,
  sounds: ENGLISH_SOUNDS.slice(i === 0 ? 0 : CHECKPOINT_INDICES[i - 1] + 1, last + 1),
}));

const NEW_SOUNDS = ENGLISH_SOUNDS.filter((s) => SOUNDS_NOT_IN_ARABIC.includes(s.code));

/**
 * The English Sounds journey: 30 stops through the English sound system, in
 * order, each opening the next. See src/data/englishSounds.ts for the
 * curriculum and its research basis.
 *
 * The stop to do now leads the page; the rest is a map of small tiles, seven
 * or so to a group, each group closed by its own test.
 */
const EnglishSounds = () => {
  const navigate = useNavigate();
  const { progress, isUnlocked, masteredCount, isLoading, isError, isFetching, refetch } = useSoundProgress();
  const { checkpoints } = useCheckpointProgress();
  const [soundOn, setSoundOn] = useSoundPref();

  const current = ENGLISH_SOUNDS.find((s) => isUnlocked(s.order_index) && !progress[s.code]?.mastered_at);
  const currentSteps = current ? (progress[current.code]?.steps_completed.length ?? 0) : 0;

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader
        section="نطق"
        meta={
          isLoading || isError ? undefined : (
            <>
              <bdi dir="ltr" className="tabular-nums">
                {masteredCount} / {ENGLISH_SOUNDS.length}
              </bdi>{" "}
              مُتقَن
            </>
          )
        }
        title="رحلة أصوات الإنجليزية"
        word="Sounds"
        hint={{
          title: "رحلة أصوات الإنجليزية",
          body: `${ENGLISH_SOUNDS.length} محطة لأصوات الإنجليزية، وأغلبها أصوات لا توجد في العربية أو نستبدلها بصوت عربي قريب. في كل محطة تسمع الصوت، وتتعلّم كيف تشكّله وكيف يُكتب، ثم تتدرّب عليه. أتقن محطة لتفتح التي تليها. أما الأصوات التي ليست في العربية فمفتوحة لك من البداية.`,
        }}
        action={
          <button
            type="button"
            onClick={() => setSoundOn(!soundOn)}
            className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={soundOn ? "كتم الأصوات" : "تشغيل الأصوات"}
          >
            {soundOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>
        }
      />

      {isLoading ? (
        <div role="status" className="grid gap-8 lg:grid-cols-[2fr_3fr]">
          <span className="sr-only">جارٍ التحميل…</span>
          <Skeleton className="h-[184px] rounded-[28px]" />
          <Skeleton className="h-[480px] rounded-[28px]" />
        </div>
      ) : isError ? (
        // A failed read looks like no progress at all, so the map is not drawn:
        // it would lock every stop the learner has already opened.
        <LoadError title="تعذّر تحميل تقدّمك" onRetry={() => void refetch()} retrying={isFetching} />
      ) : (
        <>
          <MilestoneBanner masteredCount={masteredCount} />
          <div className="grid gap-8 lg:grid-cols-[2fr_3fr] lg:items-start">
            <div className="lg:sticky lg:top-6">
              {current && (
                <BandTile
                  size="lead"
                  title={currentSteps > 0 ? "أكمل محطتك" : masteredCount > 0 ? "المحطة التالية" : "ابدأ من هنا"}
                  subtitle={
                    currentSteps > 0
                      ? `أنهيت ${currentSteps} من ${SOUND_STEPS.length} خطوات`
                      : `المحطة ${current.order_index + 1} · ${current.keyword_ar}`
                  }
                  word={current.keyword}
                  onClick={() => navigate(`/sounds/${current.code}`)}
                />
              )}
              <div className={cn("border-border", current ? "mt-4 border-t" : "border-t")}>
                <WordRow
                  title="أزواج الأصوات"
                  subtitle="درّب أذنك على كلمتين متشابهتين"
                  word="Pairs"
                  to="/sounds/pairs"
                />
                <WordRow title="تمرين النطق" subtitle="سجّل كلماتك واسمع أين تخطئ" word="Say it" to="/pronunciation" />
              </div>
            </div>

            <div className="space-y-10">
              <section aria-labelledby="sounds-new">
                <div className="flex items-baseline justify-between gap-3 border-t border-foreground/70 pt-2">
                  <h2 id="sounds-new" className="text-subtitle font-semibold">أصوات ليست في العربية</h2>
                  <span className="text-xs text-muted-foreground">مفتوحة لك الآن</span>
                </div>
                <ul className="mt-1">
                  {NEW_SOUNDS.map((sound) => (
                    <li key={sound.code}>
                      <Link
                        to={`/sounds/${sound.code}`}
                        className="flex min-h-14 items-center gap-3 border-b border-border py-2 hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span dir="ltr" lang="en" data-no-translate className="w-12 shrink-0 text-end font-english text-2xl font-bold leading-8">{sound.display}</span>
                        <span dir="ltr" lang="en" data-no-translate className="min-w-0 flex-1 text-start font-english text-[17px] leading-7">{sound.keyword}</span>
                        {progress[sound.code]?.mastered_at && <Check className="h-4 w-4 shrink-0 text-success-ink" role="img" aria-label="أتقنته" />}
                        <ChevronOpen className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
              {GROUPS.map(({ checkpoint, last, sounds }) => {
                const groupDone = sounds.filter((s) => progress[s.code]?.mastered_at).length;
                const open = !!progress[ENGLISH_SOUNDS[last].code]?.mastered_at;
                const best = checkpoints[checkpoint]?.score;
                return (
                  <section key={checkpoint} aria-labelledby={`sounds-group-${checkpoint}`}>
                    <div className="flex items-baseline justify-between gap-3 border-t border-foreground/70 pt-2">
                      <h2 id={`sounds-group-${checkpoint}`} className="text-subtitle font-semibold">
                        {`المجموعة ${checkpoint + 1}`}
                      </h2>
                      <span className="text-xs tabular-nums text-muted-foreground">{`${groupDone} من ${sounds.length}`}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 xl:grid-cols-5">
                      {sounds.map((sound) => {
                        const unlocked = isUnlocked(sound.order_index);
                        const row = progress[sound.code];
                        const mastered = !!row?.mastered_at;
                        const steps = row?.steps_completed.length ?? 0;
                        const isCurrent = sound.code === current?.code;
                        return (
                          <button
                            key={sound.code}
                            type="button"
                            disabled={!unlocked}
                            aria-label={`الصوت ${sound.code}${unlocked ? "" : " (مقفل)"}`}
                            aria-current={isCurrent ? "step" : undefined}
                            onClick={(e) => {
                              tapFeedback(e.currentTarget);
                              navigate(`/sounds/${sound.code}`);
                            }}
                            className={cn(
                              "relative flex min-h-24 flex-col items-center justify-center gap-1 rounded-[20px] border-2 px-2 py-3 transition-colors",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                              unlocked ? "border-transparent bg-card hover:border-foreground/40" : "border-border text-muted-foreground",
                              isCurrent && "border-foreground",
                            )}
                          >
                            <span dir="ltr" lang="en" data-no-translate className="font-english text-2xl font-bold leading-8">
                              {sound.display}
                            </span>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {!mastered && steps > 0 ? `${steps}/${SOUND_STEPS.length} خطوات` : sound.order_index + 1}
                            </span>
                            {mastered && <Check className="absolute end-2 top-2 h-4 w-4 text-success-ink" aria-hidden />}
                            {!unlocked && <Lock className="absolute end-2 top-2 h-3.5 w-3.5" aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 border-t border-border">
                      <WordRow
                        title={`اختبار المجموعة ${checkpoint + 1}`}
                        subtitle={
                          best !== undefined
                            ? `أفضل نتيجة ${best}%`
                            : open
                              ? "كلمات من كل ما مرّ بك"
                              : "يُفتح بعد إتقان المجموعة"
                        }
                        word="Test"
                        done={best !== undefined}
                        disabled={!open}
                        onClick={() => navigate(`/sounds/checkpoint/${checkpoint}`)}
                      />
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
};

export default EnglishSounds;
