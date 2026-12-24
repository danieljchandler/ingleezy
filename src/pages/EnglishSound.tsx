import { Link, useNavigate, useParams } from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { ENGLISH_SOUNDS, SOUNDS_BY_CODE, SOUND_STEPS, type SoundStepId } from "@/data/englishSounds";
import { useAuth } from "@/hooks/useAuth";
import { useSoundProgress } from "@/hooks/useSoundProgress";
import { EmptyState } from "@/components/layout/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { PageCorner } from "@/components/shell/PageCorner";
import { SoundAudioButton } from "@/components/sounds/SoundAudioButton";
import { MouthGuidePanel } from "@/components/sounds/MouthGuidePanel";
import { SpellingPanel } from "@/components/sounds/SpellingPanel";
import { SpotTheSoundGame } from "@/components/sounds/SpotTheSoundGame";
import { MinimalPairGame } from "@/components/sounds/MinimalPairGame";
import { XPPopupHost, fireXPPopup } from "@/components/sounds/XPPopup";
import { ChevronBack, ChevronNext } from "@/components/shared/DirectionalIcon";
import { Button } from "@/components/ui/button";
import { tapFeedback } from "@/lib/tapFeedback";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const STEP_LABELS: Record<SoundStepId, string> = {
  meet: "تعرّف على الصوت",
  mouth: "شكّل الصوت",
  spell: "كيف يُكتب",
  examples: "كلمات فيها الصوت",
  spot: "اكتشف الصوت",
  contrast: "ميّز بينهما",
};

const POSITION_LABEL: Record<"initial" | "medial" | "final", string> = {
  initial: "في البداية",
  medial: "في المنتصف",
  final: "في النهاية",
};

/** Each stop is its own lesson: without the key, "next sound" would open on the last step, already ticked. */
const EnglishSound = () => {
  const { soundCode } = useParams();
  return <SoundLesson key={soundCode} soundCode={soundCode} />;
};

const SoundLesson = ({ soundCode }: { soundCode?: string }) => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const sound = soundCode ? SOUNDS_BY_CODE[soundCode] : undefined;
  const { progress, completeStep } = useSoundProgress();
  const [stepIdx, setStepIdx] = useState(0);
  const [done, setDone] = useState<Record<SoundStepId, boolean>>({} as Record<SoundStepId, boolean>);

  // Hydrate done from saved progress
  useEffect(() => {
    if (!sound) return;
    const row = progress[sound.code];
    if (row) {
      const map = {} as Record<SoundStepId, boolean>;
      for (const s of row.steps_completed) map[s] = true;
      setDone(map);
    }
  }, [sound, progress]);

  const next = ENGLISH_SOUNDS[(sound?.order_index ?? 0) + 1];

  const handleStepDone = async (step: SoundStepId, extra?: { spotScore?: number; soundScore?: number }) => {
    if (!sound || done[step]) return;
    setDone((d) => ({ ...d, [step]: true }));
    // Signed out there is nowhere to save it; the line under the steps says so.
    if (!user) return;
    try {
      await completeStep({ soundCode: sound.code, step, ...extra });
      fireXPPopup(5);
    } catch (e) {
      console.error(e);
      toast.error("لم تُحفظ هذه الخطوة");
    }
  };

  const allDone = useMemo(() => SOUND_STEPS.every((s) => done[s]), [done]);

  if (!sound) {
    return (
      <AppShell>
        <PageCorner />
        <EmptyState
          title="الصوت غير موجود."
          body="ربما تغيّر الرابط. كل الأصوات في الخريطة."
          action={<Button onClick={() => navigate("/sounds")}>العودة إلى الخريطة</Button>}
        />
      </AppShell>
    );
  }

  const step = SOUND_STEPS[stepIdx];

  return (
    <AppShell compact>
      <XPPopupHost />
      <div className="mb-4 flex items-center justify-between">
        <PageCorner />
        <Button variant="ghost" onClick={() => navigate("/sounds")}>
          الخريطة
        </Button>
      </div>

      <div className="mx-auto w-full max-w-xl">
        <header className="mb-6">
          <div className="flex justify-between gap-3 border-t border-foreground/70 pt-2 text-xs leading-5 text-muted-foreground">
            <span>
              الخطوة {stepIdx + 1} من {SOUND_STEPS.length}
            </span>
            <span dir="ltr" lang="en" data-no-translate className="font-english">
              {sound.ipa}
            </span>
          </div>
          {/* The bar is thin; what is tapped is 44px tall. */}
          <div className="flex gap-1.5">
            {SOUND_STEPS.map((s, i) => (
              <button
                key={s}
                type="button"
                onClick={(e) => {
                  tapFeedback(e.currentTarget);
                  setStepIdx(i);
                }}
                className="group flex h-11 flex-1 items-center focus-visible:outline-none"
                aria-label={`الخطوة ${i + 1}: ${STEP_LABELS[s]}`}
                aria-current={i === stepIdx ? "step" : undefined}
                data-done={done[s] || undefined}
              >
                <span
                  className={cn(
                    "h-1.5 w-full rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring",
                    i === stepIdx ? "bg-primary" : done[s] ? "bg-success" : "bg-foreground/15",
                  )}
                />
              </button>
            ))}
          </div>
          <h1 className="font-heading text-title font-semibold">{STEP_LABELS[step]}</h1>
          {!user && !authLoading && (
            <p className="mt-1 text-[15px] leading-7 text-muted-foreground">
              جرّب الدرس كما تحب.{" "}
              <Link to="/auth" className="font-semibold text-foreground underline underline-offset-4">
                سجّل الدخول
              </Link>{" "}
              ليُحفظ تقدّمك.
            </p>
          )}
        </header>

        {/* Step content */}
        <div className="min-h-[360px]">
          {step === "meet" && (
            <div className="space-y-6 text-center">
              <div className="rounded-[28px] bg-card px-5 py-8">
                <p
                  lang="en"
                  dir="ltr"
                  data-no-translate
                  className="font-english text-[88px] font-bold leading-none text-foreground"
                >
                  {sound.display}
                </p>
                <p lang="en" dir="ltr" data-no-translate className="mt-6 font-english text-2xl text-foreground">
                  {sound.keyword}
                </p>
                <p className="mt-1 text-[15px] leading-7 text-muted-foreground">{sound.keyword_ar}</p>
              </div>
              <div className="flex items-center justify-center">
                <SoundAudioButton
                  text={sound.keyword}
                  size="lg"
                  autoplay
                  label="شغّل الصوت"
                  className="h-20 w-20 bg-accent text-accent-foreground"
                />
              </div>
              <Button
                onClick={(e) => {
                  tapFeedback(e.currentTarget);
                  handleStepDone("meet");
                  setStepIdx(1);
                }}
                size="lg"
                className="w-full"
              >
                سمعته <ChevronNext className="h-4 w-4 ms-1" />
              </Button>
            </div>
          )}

          {step === "mouth" && (
            <div className="space-y-4">
              <MouthGuidePanel sound={sound} />
              <Button
                onClick={(e) => {
                  tapFeedback(e.currentTarget);
                  handleStepDone("mouth");
                  setStepIdx(2);
                }}
                size="lg"
                className="w-full mt-4"
              >
                فهمت الفرق <ChevronNext className="h-4 w-4 ms-1" />
              </Button>
            </div>
          )}

          {step === "spell" && (
            <div className="space-y-4">
              <SpellingPanel sound={sound} />
              <Button
                onClick={(e) => {
                  tapFeedback(e.currentTarget);
                  handleStepDone("spell");
                  setStepIdx(3);
                }}
                size="lg"
                className="w-full mt-4"
              >
                واضح <ChevronNext className="h-4 w-4 ms-1" />
              </Button>
            </div>
          )}

          {step === "examples" && (
            <div>
              <p className="mb-3 text-[15px] leading-7 text-muted-foreground">كلمات حقيقية تحمل هذا الصوت</p>
              <div className="border-t border-border">
                {sound.examples.map((ex) => (
                  <div key={ex.en} className="flex min-h-[68px] items-center gap-4 border-b border-border py-3">
                    <SoundAudioButton text={ex.en} size="md" label={`شغّل ${ex.en}`} />
                    <div className="flex-1 min-w-0">
                      <p
                        lang="en"
                        dir="ltr"
                        data-no-translate
                        className="text-end font-english text-2xl font-semibold text-foreground"
                      >
                        {ex.en}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {ex.ar} · {POSITION_LABEL[ex.position]}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <Button
                onClick={(e) => {
                  tapFeedback(e.currentTarget);
                  handleStepDone("examples");
                  setStepIdx(4);
                }}
                size="lg"
                className="w-full mt-4"
              >
                حسناً <ChevronNext className="h-4 w-4 ms-1" />
              </Button>
            </div>
          )}

          {step === "spot" && (
            <div className="space-y-4">
              <SpotTheSoundGame sound={sound} onComplete={(score) => handleStepDone("spot", { spotScore: score })} />
              {done.spot && (
                <Button
                  onClick={(e) => {
                    tapFeedback(e.currentTarget);
                    setStepIdx(5);
                  }}
                  size="lg"
                  className="w-full"
                >
                  التالي <ChevronNext className="h-4 w-4 ms-1" />
                </Button>
              )}
            </div>
          )}

          {step === "contrast" && (
            <div className="space-y-6">
              <MinimalPairGame
                sound={sound}
                onComplete={(score) => handleStepDone("contrast", { soundScore: score })}
              />
              {done.contrast && (
                <div className="space-y-3">
                  {allDone && (
                    <div className="rounded-[28px] bg-primary p-5 text-center text-primary-foreground">
                      <p className="text-lg font-semibold leading-8">أتقنت الصوت!</p>
                      {user && <p className="text-[13px] leading-5 text-primary-foreground/80">+30 XP</p>}
                    </div>
                  )}
                  {next ? (
                    <Button
                      onClick={(e) => {
                        tapFeedback(e.currentTarget);
                        navigate(`/sounds/${next.code}`);
                      }}
                      size="lg"
                      className="w-full"
                    >
                      الصوت التالي <ChevronNext className="h-4 w-4 ms-1" />
                    </Button>
                  ) : (
                    <Button
                      onClick={(e) => {
                        tapFeedback(e.currentTarget);
                        navigate("/sounds");
                      }}
                      size="lg"
                      className="w-full"
                    >
                      العودة إلى الخريطة
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom nav */}
        <div className="mt-6 flex items-center justify-between">
          <Button
            variant="ghost"
            onClick={(e) => {
              tapFeedback(e.currentTarget);
              setStepIdx(Math.max(0, stepIdx - 1));
            }}
            disabled={stepIdx === 0}
          >
            <ChevronBack className="h-4 w-4 me-1" /> رجوع
          </Button>
          {done[step] && <Check className="h-5 w-5 text-success-ink" aria-label="أنهيت هذه الخطوة" />}
          <Button
            variant="ghost"
            onClick={(e) => {
              tapFeedback(e.currentTarget);
              setStepIdx(Math.min(SOUND_STEPS.length - 1, stepIdx + 1));
            }}
            disabled={stepIdx === SOUND_STEPS.length - 1}
          >
            تخطَّ <ChevronNext className="h-4 w-4 ms-1" />
          </Button>
        </div>
      </div>
    </AppShell>
  );
};

export default EnglishSound;
