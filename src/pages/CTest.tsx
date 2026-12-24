import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BandTile } from "@/components/caption";
import { GapPassage } from "@/components/ctest/GapPassage";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { SessionFrame } from "@/components/session/SessionFrame";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { resultLevel, useCTestResults } from "@/hooks/useCTestResults";
import { useUserLevel } from "@/hooks/useUserLevel";
import { buildPassage, compareLevels, outcomeOf, PASSAGES, scorePassage, shouldStop, type PassageScore } from "@/lib/cTest";
import { PAGE_HINTS } from "@/lib/pageHints";

const AI_CONTEXT = {
  kind: "page" as const,
  title: "Reading check (C-test)",
  summary:
    "The learner is taking a test: half of some words is missing and they restore it. Explain how it works if asked, and never give or confirm an answer.",
  content: "",
};

const EVERY_PASSAGE = PASSAGES.map((p) => buildPassage(p));

/** The longer check beside the placement quiz. It estimates a reading level and leaves the lessons' level alone. */
const CTest = () => {
  const navigate = useNavigate();
  const { placementLevel } = useUserLevel();
  const { past, save } = useCTestResults();
  const [phase, setPhase] = useState<"intro" | "test" | "result">("intro");
  const [answers, setAnswers] = useState<string[]>([]);
  const [checked, setChecked] = useState<PassageScore | null>(null);
  const [scores, setScores] = useState<PassageScore[]>([]);
  usePageAiContext(phase === "test" ? AI_CONTEXT : null);

  const index = checked ? scores.length - 1 : scores.length;
  const passage = EVERY_PASSAGE[index];
  const outcome = useMemo(() => outcomeOf(scores), [scores]);

  const begin = () => {
    setScores([]);
    setAnswers([]);
    setChecked(null);
    save.reset();
    setPhase("test");
    window.scrollTo({ top: 0 });
  };

  const check = () => {
    const score = scorePassage(passage, answers);
    setChecked(score);
    setScores([...scores, score]);
    window.scrollTo({ top: 0 });
  };

  const last = !!checked && (shouldStop(checked) || scores.length === EVERY_PASSAGE.length);
  const goOn = () => {
    setChecked(null);
    setAnswers([]);
    window.scrollTo({ top: 0 });
    if (!last) return;
    setPhase("result");
    save.mutate({ outcome, scores });
  };

  if (phase === "test") {
    const filled = answers.filter((a) => a?.trim()).length;
    return (
      <AppShell compact wide>
        <SessionFrame
          onExit={() => setPhase("intro")}
          position={index + (checked ? 1 : 0)}
          total={EVERY_PASSAGE.length}
          meta={`النص ${index + 1} من ${EVERY_PASSAGE.length}`}
          action={
            checked ? (
              <Button size="lg" className="w-full" onClick={goOn}>
                {last ? "النتيجة" : "النص التالي"}
              </Button>
            ) : (
              <Button size="lg" className="w-full" disabled={filled === 0} onClick={check}>
                تحقّق
              </Button>
            )
          }
        >
          <div className="mx-auto w-full max-w-3xl">
            <h1 className="text-title font-semibold">{passage.title}</h1>
            <p role="status" className="mb-4 text-[15px] leading-7 text-muted-foreground">
              {checked
                ? `${checked.correct} من ${checked.total} صحيحة`
                : `أكمل الكلمات الناقصة. كتبت ${filled} من ${passage.gaps.length}`}
            </p>
            <GapPassage
              key={index}
              passage={passage}
              answers={answers}
              onAnswer={(i, value) =>
                setAnswers((list) => Array.from({ length: passage.gaps.length }, (_, n) => (n === i ? value : list[n] ?? "")))
              }
              score={checked}
              onSubmit={check}
            />
          </div>
        </SessionFrame>
      </AppShell>
    );
  }

  const against = compareLevels(outcome.level, placementLevel);

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader section="المستوى" title="اختبار القراءة" word="C-test" hint={PAGE_HINTS["c-test"]} />

      {phase === "result" ? (
        <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
          <section aria-labelledby="c-result" className="rounded-[28px] bg-accent p-6 text-accent-foreground">
            <h2 id="c-result" className="text-[15px] leading-7">
              مستواك التقريبي في القراءة
            </h2>
            <p className="font-display text-6xl font-bold leading-tight">
              {outcome.level ?? <span className="text-3xl leading-[3rem]">بداية A1</span>}
            </p>
            <p className="mt-2 text-[15px] leading-7">{`أكملت ${outcome.score}% من كل النصوص`}</p>
          </section>

          <div className="space-y-6">
            {against && (
              <p className="text-lg leading-8">
                {against === "same"
                  ? `هذا قريب من مستوى دروسك الآن: ${placementLevel}`
                  : against === "higher"
                    ? `دروسك الآن على مستوى ${placementLevel}، وقراءتك أعلى منه. لم نغيّر شيئاً.`
                    : `دروسك الآن على مستوى ${placementLevel}، وهذا الاختبار أعطى أقل منه. لم نغيّر شيئاً.`}
              </p>
            )}
            <p className="text-[15px] leading-7 text-muted-foreground">
              هذا تقدير للقراءة فقط، ولا يقيس السمع ولا الكلام. مستوى دروسك يتغيّر من اختبار تحديد المستوى.
            </p>
            <ul className="border-t border-border">
              {scores.map((s) => (
                <li key={s.level} className="flex min-h-12 items-center justify-between border-b border-border">
                  <span className="font-semibold">{s.level}</span>
                  <span className="tabular-nums text-muted-foreground">{`${s.correct} من ${s.total}`}</span>
                </li>
              ))}
            </ul>
            {save.isPending && (
              <p role="status" className="flex items-center gap-2 text-[15px] text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                نحفظ نتيجتك…
              </p>
            )}
            {save.isError && (
              <div role="alert">
                <p className="text-[15px] leading-7">لم تُحفظ نتيجتك.</p>
                <Button variant="outline" className="mt-2" onClick={() => save.mutate({ outcome, scores })}>
                  احفظها مرة أخرى
                </Button>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <Button size="lg" onClick={() => navigate("/learn")}>
                أكمل التعلّم
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate("/placement")}>
                اختبار تحديد المستوى
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
          <div>
            <BandTile
              size="lead"
              title="ابدأ الاختبار"
              subtitle="خمسة نصوص قصيرة، من السهل إلى الصعب. نحو عشر دقائق."
              word="Read"
              onClick={begin}
            />
            <p className="mt-4 text-[15px] leading-7 text-muted-foreground">
              الجملة الأولى من كل نص كاملة. بعدها ينقص آخر بعض الكلمات، وتكتب أنت الحروف الناقصة.
            </p>
            <p dir="ltr" lang="en" className="mt-3 rounded-2xl bg-card px-5 py-4 font-english text-xl leading-9">
              She drinks cof<span className="border-b-2 border-success font-semibold">fee</span> every mor
              <span className="border-b-2 border-success font-semibold">ning</span>.
            </p>
          </div>
          <section aria-labelledby="c-past">
            <h2 id="c-past" className="text-subtitle font-semibold">
              نتائجك السابقة
            </h2>
            {past.isError ? (
              <div role="alert" className="mt-2">
                <p className="text-[15px] leading-7 text-muted-foreground">تعذّر تحميل نتائجك.</p>
                <Button variant="outline" className="mt-2" onClick={() => void past.refetch()}>
                  حاول مرة أخرى
                </Button>
              </div>
            ) : !past.data ? (
              <p role="status" className="mt-3">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
                <span className="sr-only">جارٍ التحميل…</span>
              </p>
            ) : past.data.length === 0 ? (
              <p className="mt-1 text-[15px] leading-7 text-muted-foreground">لا نتائج بعد. أعد الاختبار كل شهرين لترى الفرق.</p>
            ) : (
              <ol className="mt-2 border-t border-border">
                {past.data.map((r) => {
                  const day = new Date(r.taken_at);
                  return (
                    <li key={r.id} className="flex min-h-14 items-center gap-4 border-b border-border">
                      <span dir="ltr" className="w-20 text-[13px] tabular-nums text-muted-foreground">
                        {`${day.getDate()}/${day.getMonth() + 1}/${day.getFullYear()}`}
                      </span>
                      <span className="flex-1 text-lg font-semibold">{resultLevel(r.detail) ?? "بداية A1"}</span>
                      <span className="tabular-nums text-muted-foreground">{Math.round(Number(r.score))}%</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
};

export default CTest;
