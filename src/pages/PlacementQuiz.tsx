import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DIALECT_LABELS } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { levelFromCefr, saveOnboardingDraft } from "@/lib/onboardingDraft";
import { cn } from "@/lib/utils";

type Choice = { text: string; text_arabic: string };
type Question = {
  question_arabic: string;
  question_english: string;
  skill_type: string;
  difficulty: string;
  choices: Choice[];
  correct_index: number;
};
type AnswerRecord = { correct: boolean; difficulty: string; skill_type: string };
type Result = { cefr_level: string; confidence: number; strengths: string[]; weaknesses: string[] };

/** The six CEFR levels, as the steps drawn on the intro. */
const CEFR_STEPS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

const SKILL_NAMES: Record<string, string> = {
  vocabulary: "المفردات",
  grammar: "القواعد",
  reading: "القراءة",
  translation: "الترجمة",
  general_comprehension: "الفهم العام",
};
const skillName = (skill: string) => SKILL_NAMES[skill] ?? skill.replace(/_/g, " ");

const CEFR_DESCRIPTIONS: Record<string, { label: string; desc: string }> = {
  A1: { label: "مبتدئ", desc: "تفهم وتستخدم عبارات يومية بسيطة وجمل قصيرة." },
  A2: { label: "أساسي", desc: "تتواصل في المهام اليومية البسيطة وتستطيع وصف نفسك." },
  B1: { label: "متوسط", desc: "تتصرّف في أغلب مواقف السفر وتتحدث عن تجاربك." },
  B2: { label: "فوق المتوسط", desc: "تتحدث بطلاقة مع المتحدثين الأصليين وتفهم نصوصاً معقّدة." },
  C1: { label: "متقدّم", desc: "تعبّر عن نفسك بطلاقة وتستخدم اللغة بمرونة اجتماعياً وأكاديمياً." },
  C2: { label: "إتقان", desc: "تفهم كل شيء تقريباً وتعبّر بعفوية ودقة." },
};

const TOTAL_QUESTIONS = 20;
const BATCH_SIZE = 5;
/** How long the right answer stays marked before the next question. */
const FEEDBACK_MS = 1500;

/** The scale itself: this page is the one about where you are on it. */
function LevelSteps({ at }: { at?: string }) {
  return (
    <ol aria-hidden dir="ltr" className="flex w-fit items-end gap-1.5">
      {CEFR_STEPS.map((level, i) => (
        <li key={level} className="flex w-11 flex-col items-center gap-1.5">
          <span
            className={cn("w-full rounded-t-lg", at === undefined ? "bg-foreground" : level === at ? "bg-accent" : "bg-foreground/25")}
            style={{ height: 16 + i * 12 }}
          />
          <span className={cn("font-english text-xs font-bold", level !== at && "text-muted-foreground")}>{level}</span>
        </li>
      ))}
    </ol>
  );
}

export default function PlacementQuiz() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Onboarding's level question links here and gets its answer from here.
  const fromOnboarding = searchParams.get("from") === "onboarding";
  const { user } = useAuth();
  const { activeDialect } = useDialect();

  const [phase, setPhase] = useState<"intro" | "quiz" | "results">("intro");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [showArabic, setShowArabic] = useState(false);
  const [results, setResults] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  /** What stopped the quiz: the next questions, or the score. The answers stay. */
  const [stalled, setStalled] = useState<{ on: "questions" | "score"; error: unknown } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const fetchBatch = useCallback(
    async (history: AnswerRecord[]) => {
      setLoading(true);
      setStalled(null);
      try {
        const { data, error } = await supabase.functions.invoke("placement-quiz", {
          body: {
            action: "generate",
            current_difficulty: history.length > 0 ? undefined : "B1",
            question_number: history.length,
            history,
            dialect: activeDialect,
          },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        if (!data?.questions?.length) throw new Error("no questions returned");
        setQuestions(data.questions as Question[]);
        setCurrentIndex(0);
        setPhase("quiz");
      } catch (error) {
        console.error("Failed to fetch questions:", error);
        setStalled({ on: "questions", error });
      } finally {
        setLoading(false);
      }
    },
    [activeDialect],
  );

  const score = useCallback(
    async (history: AnswerRecord[]) => {
      setLoading(true);
      setStalled(null);
      try {
        const { data, error } = await supabase.functions.invoke("placement-quiz", {
          // dialect: the server appends this run to placement_history (C4).
          body: { action: "score", history, dialect: activeDialect },
        });
        if (error) throw error;
        if (!data?.cefr_level) throw new Error("no level returned");
        setResults({ confidence: 0, strengths: [], weaknesses: [], ...data });
        setPhase("results");
      } catch (error) {
        // No level is honest; a guessed one would be saved as the learner's.
        console.error("Failed to score the placement test:", error);
        setStalled({ on: "score", error });
      } finally {
        setLoading(false);
      }
    },
    [activeDialect],
  );

  const restart = () => {
    setPhase("intro");
    setResults(null);
    setAnswers([]);
    setQuestions([]);
    setStalled(null);
  };

  const answer = (choice: number) => {
    if (selected !== null) return;
    const question = questions[currentIndex];
    const updated = [
      ...answers,
      { correct: choice === question.correct_index, difficulty: question.difficulty, skill_type: question.skill_type },
    ];
    setSelected(choice);

    timer.current = setTimeout(() => {
      setSelected(null);
      setAnswers(updated);
      if (updated.length >= TOTAL_QUESTIONS) void score(updated);
      else if (updated.length % BATCH_SIZE === 0) void fetchBatch(updated);
      else setCurrentIndex((i) => i + 1);
    }, FEEDBACK_MS);
  };

  const saveAndContinue = async () => {
    if (!results || !user) {
      navigate("/");
      return;
    }
    setSaving(true);
    try {
      const dialectKey = activeDialect.toLowerCase(); // gulf | egyptian | yemeni
      const nowIso = new Date().toISOString();
      const updates: Record<string, unknown> = {
        // Per-dialect placement
        [`placement_level_${dialectKey}`]: results.cefr_level,
        [`placement_taken_at_${dialectKey}`]: nowIso,
        // Keep legacy fields in sync for backwards-compat with older code paths
        placement_level: results.cefr_level,
        placement_taken_at: nowIso,
        proficiency_level: levelFromCefr(results.cefr_level),
      };
      const { error } = await supabase
        .from("profiles")
        .update(updates as never)
        .eq("user_id", user.id);
      if (error) throw error;
      toast.success(`تم ضبط مستواك على ${results.cefr_level}`);
      if (fromOnboarding) {
        saveOnboardingDraft({ level: levelFromCefr(results.cefr_level), step: "purpose" });
        navigate("/onboarding", { replace: true });
      } else {
        navigate("/");
      }
    } catch (error) {
      console.error(error);
      toast.error("تعذّر حفظ النتيجة");
    } finally {
      setSaving(false);
    }
  };

  const question = questions[currentIndex];
  const number = Math.min(TOTAL_QUESTIONS, answers.length + 1);

  if (phase === "intro") {
    return (
      <AppShell>
        <PageCorner className="mb-5" />
        <PageHeader title="اختبار تحديد المستوى" word="Level test" />
        <LevelSteps />
        <p className="mt-6 text-[17px] leading-8">
          أسئلة قصيرة تصعب أو تسهل حسب إجاباتك، ثم ترى مستواك من A1 إلى C2 ونختار لك ما يناسبه.
        </p>
        <dl className="mt-5 flex gap-10 border-y border-border py-4">
          <div className="flex flex-col-reverse">
            <dt className="text-[13px] leading-5 text-muted-foreground">سؤالاً</dt>
            <dd className="font-display text-3xl font-bold leading-9">{TOTAL_QUESTIONS}</dd>
          </div>
          <div className="flex flex-col-reverse">
            <dt className="text-[13px] leading-5 text-muted-foreground">دقائق تقريباً</dt>
            <dd className="font-display text-3xl font-bold leading-9">5</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          {`الأسئلة بالإنجليزية، وتستطيع إظهار الترجمة (${DIALECT_LABELS[activeDialect]}). إن لم تعرف الجواب فخمّن: الخطأ يساعدنا على تحديد مستواك.`}
        </p>
        {stalled && !loading && (
          <QueryErrorState size="inline" className="mt-5" error={stalled.error} onRetry={() => void fetchBatch([])} title="تعذّر تحميل الأسئلة" />
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={() => void fetchBatch([])} disabled={loading} className="h-12 min-w-48 bg-accent text-base text-accent-foreground hover:bg-accent/90">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-label="جارٍ تحميل الأسئلة" /> : "ابدأ الاختبار"}
          </Button>
          <Button variant="ghost" onClick={() => (fromOnboarding ? navigate("/onboarding") : navigate(-1))} className="h-12">
            رجوع
          </Button>
        </div>
        <Button asChild variant="outline" className="mt-3 h-12 w-full">
          <Link to="/placement/c-test">اختبار أطول: أكمل الكلمات في نص</Link>
        </Button>
      </AppShell>
    );
  }

  if (phase === "results" && results) {
    const level = CEFR_DESCRIPTIONS[results.cefr_level];
    const skills = [
      { title: "أقوى مهاراتك", list: results.strengths },
      { title: "يحتاج تدريباً", list: results.weaknesses },
    ].filter(({ list }) => list.length > 0);
    return (
      <AppShell>
        <PageCorner className="mb-5" />
        <div className="border-t border-foreground/70 pt-2 text-xs leading-5 text-muted-foreground">نتيجتك</div>
        <h1 className="mt-1 font-display text-[112px] font-bold leading-[120px]">{results.cefr_level}</h1>
        <p className="font-heading text-2xl font-semibold leading-9">{level?.label ?? results.cefr_level}</p>
        {level && <p className="mt-1 text-[17px] leading-8 text-muted-foreground">{level.desc}</p>}
        <div className="mt-6">
          <LevelSteps at={results.cefr_level} />
        </div>
        {results.confidence > 0 && (
          <p className="mt-4 text-sm leading-6 text-muted-foreground">{`نحن واثقون من هذه النتيجة بنسبة ${results.confidence}%.`}</p>
        )}
        {skills.length > 0 && (
          <dl className="mt-5 divide-y divide-border border-y border-border">
            {skills.map(({ title, list }) => (
              <div key={title} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                <dt className="w-32 shrink-0 text-sm text-muted-foreground">{title}</dt>
                <dd className="flex flex-wrap gap-x-4 font-semibold">
                  {list.map((skill) => <span key={skill}>{skillName(skill)}</span>)}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-7 flex flex-wrap gap-3">
          <Button onClick={() => void saveAndContinue()} disabled={saving} className="h-12 min-w-48 text-base">
            {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-label="جارٍ الحفظ" /> : fromOnboarding ? "تابع" : "ابدأ التعلم"}
          </Button>
          <Button variant="ghost" onClick={restart} className="h-12">أعد الاختبار</Button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
        <PageCorner className="mb-5" />
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold leading-6">{`سؤال ${number} من ${TOTAL_QUESTIONS}`}</p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
          أظهر الترجمة
          <Switch checked={showArabic} onCheckedChange={setShowArabic} />
        </label>
      </div>
      <div aria-hidden className="mb-7 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-foreground transition-[width] duration-500" style={{ width: `${(answers.length / TOTAL_QUESTIONS) * 100}%` }} />
      </div>

      {loading ? (
        <LoadingPanel variant="page" />
      ) : stalled ? (
        <QueryErrorState
          error={stalled.error}
          title={stalled.on === "score" ? "تعذّر حساب النتيجة" : "تعذّر تحميل الأسئلة"}
          onRetry={() => void (stalled.on === "score" ? score(answers) : fetchBatch(answers))}
        />
      ) : question ? (
        <div key={`${answers.length}-${currentIndex}`}>
          <p className="text-[13px] leading-5 text-muted-foreground">{skillName(question.skill_type)}</p>
          <h1 dir="ltr" lang="en" className="mt-1 text-left font-english text-2xl font-semibold leading-9">{question.question_english}</h1>
          {showArabic && <p dir="rtl" lang="ar" className="mt-2 text-right text-base leading-7 text-muted-foreground" data-no-translate>{question.question_arabic}</p>}

          <div className="mt-6 space-y-2.5">
            {question.choices.map((choice, i) => {
              const answered = selected !== null;
              const right = answered && i === question.correct_index;
              const wrong = answered && i === selected && !right;
              return (
                <button
                  key={i}
                  type="button"
                  dir="ltr"
                  onClick={() => answer(i)}
                  disabled={answered}
                  className={cn(
                    "flex min-h-[60px] w-full items-center gap-3 rounded-2xl border-2 bg-card px-4 py-3 text-left transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    right ? "border-success" : wrong ? "border-destructive" : "border-transparent",
                    answered ? !right && !wrong && "opacity-55" : "hover:border-foreground/40",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span lang="en" className="block font-english text-[17px] font-medium leading-7">{choice.text}</span>
                    {showArabic && <span dir="rtl" lang="ar" className="block text-right text-sm leading-6 text-muted-foreground" data-no-translate>{choice.text_arabic}</span>}
                  </span>
                  {right && (
                    <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-success-ink">
                      <span>الصحيحة</span>
                      <Check className="h-5 w-5" aria-hidden />
                    </span>
                  )}
                  {wrong && (
                    <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-destructive">
                      <span>إجابتك</span>
                      <X className="h-5 w-5" aria-hidden />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
