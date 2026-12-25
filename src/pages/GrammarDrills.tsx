import { useState, useEffect, useMemo, useRef } from "react";
import { Languages } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BandTile } from "@/components/caption/BandTile";
import { WordRow } from "@/components/caption/WordRow";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { LevelPicker } from "@/components/practice/LevelPicker";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { SessionFrame } from "@/components/session/SessionFrame";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useGrammarMastery, useRecordGrammarOutcome } from "@/hooks/useGrammarMastery";
import { useInterfaceLanguage } from "@/hooks/useInterfaceLanguage";
import { useUserLevel } from "@/hooks/useUserLevel";
import { supabase } from "@/integrations/supabase/client";
import { buildCategoryProgress, GRAMMAR_CATEGORIES } from "@/lib/grammarCategories";
import type { PageAiContext } from "@/lib/pageAiContext";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";

interface Choice {
  /** The English answer option. */
  text: string;
  /** Its gloss in the learner's dialect. */
  text_ar: string;
}

interface DrillQuestion {
  /** The English sentence/question being tested. */
  question: string;
  /** Instruction line in the learner's dialect. */
  question_ar: string;
  grammar_point: string;
  choices: Choice[];
  correct_index: number;
  /** Why the correct answer is right — in the learner's dialect. */
  explanation_ar: string;
}

const GrammarDrills = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { difficulty: userDifficulty } = useUserLevel();
  const { activeDialect } = useDialect();
  const { language } = useInterfaceLanguage();
  // Restore persisted session
  const [savedSession] = useState<any>(() => {
    try {
      const raw = localStorage.getItem('session_grammar_drills');
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (Date.now() - entry.savedAt > 4 * 60 * 60 * 1000) {
        localStorage.removeItem('session_grammar_drills');
        return null;
      }
      return entry.data;
    } catch { return null; }
  });

  const [category, setCategory] = useState<string | null>(savedSession?.category ?? null);
  const [difficulty, setDifficulty] = useState(savedSession?.difficulty ?? userDifficulty);
  const [questions, setQuestions] = useState<DrillQuestion[]>(savedSession?.questions ?? []);
  const [currentIndex, setCurrentIndex] = useState(savedSession?.currentIndex ?? 0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [score, setScore] = useState(savedSession?.score ?? 0);
  const [isLoading, setIsLoading] = useState(false);
  /** The category whose questions did not come, kept so "try again" knows which. */
  const [failedCategory, setFailedCategory] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [showArabic, setShowArabic] = useState(false);
  // One entry per question answered, in order. The order matters to the mastery
  // ladder — finishing on a miss is treated differently from finishing on a hit
  // — so this is kept rather than derived from `score`.
  const [outcomes, setOutcomes] = useState<boolean[]>(savedSession?.outcomes ?? []);

  const { data: masteryByKey } = useGrammarMastery(activeDialect);
  const recordOutcome = useRecordGrammarOutcome();
  // Guards against a second submit if the results screen re-renders or the
  // learner navigates back into it.
  const submittedRef = useRef(false);

  const categories = useMemo(
    () => buildCategoryProgress(masteryByKey ?? new Map()),
    [masteryByKey],
  );
  const focusCategory = categories.find((c) => c.focus) ?? null;
  const resultCategory = categories.find((c) => c.id === category) ?? null;

  // Tell Ask AI which grammar point is on screen, so the panel can show it and
  // the tutor can talk about it. The explanation is withheld until the learner
  // has answered — otherwise asking the AI would give away the answer.
  const currentQuestion = questions[currentIndex] as DrillQuestion | undefined;
  const answered = selectedAnswer !== null;
  const aiContext = useMemo<PageAiContext | null>(() => {
    if (!currentQuestion) return null;
    const categoryLabel = GRAMMAR_CATEGORIES.find((c) => c.id === category)?.label;
    return {
      kind: "drill",
      title: categoryLabel ? `Grammar drill: ${categoryLabel}` : "Grammar drill",
      summary: `Working through a ${difficulty} grammar drill, question ${currentIndex + 1} of ${questions.length}.`,
      content: [
        `Grammar point: ${currentQuestion.grammar_point}`,
        `Question: ${currentQuestion.question} — ${currentQuestion.question_ar}`,
        answered && `Explanation: ${currentQuestion.explanation_ar}`,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }, [currentQuestion, category, difficulty, currentIndex, questions.length, answered]);

  usePageAiContext(aiContext);

  // Persist session state, so a drill interrupted mid-way can be resumed.
  useEffect(() => {
    if (questions.length === 0) return;
    // A *finished* drill has nothing to resume and its outcomes are already
    // banked, so the entry is cleared rather than written. Left behind, it put
    // a returning learner back on the final question with the score already
    // counted and the answer cleared — and answering it again re-submitted
    // every outcome, because `submittedRef` only guards within one mount. A
    // three-question drill ended up sending four results to the mastery
    // ladder, which counts the extra one.
    try {
      if (showResult) {
        localStorage.removeItem('session_grammar_drills');
        return;
      }
      const entry = {
        data: { category, difficulty, questions, currentIndex, score, outcomes },
        savedAt: Date.now(),
      };
      localStorage.setItem('session_grammar_drills', JSON.stringify(entry));
    } catch {}
  }, [category, difficulty, questions, currentIndex, score, outcomes, showResult]);

  const fetchDrill = async (cat: string) => {
    setIsLoading(true);
    setFailedCategory(null);
    setCategory(cat);
    setQuestions([]);
    setCurrentIndex(0);
    setSelectedAnswer(null);
    setScore(0);
    setShowResult(false);
    setOutcomes([]);
    submittedRef.current = false;

    try {
      // Try pre-approved content first
      const { data: approved } = await supabase
        .from("grammar_exercises" as any)
        .select("*")
        .eq("status", "published")
        .eq("category", cat)
        .eq("difficulty", difficulty)
        .limit(10);

      if (approved && approved.length >= 3) {
        const shuffled = (approved as any[]).sort(() => Math.random() - 0.5).slice(0, 5);
        setQuestions(shuffled.map((q: any) => ({
          question: q.question ?? q.question_english ?? "",
          question_ar: q.question_ar ?? q.question_arabic ?? "",
          grammar_point: q.grammar_point,
          choices: (q.choices as any[]).map((c) => ({
            text: c.text ?? c.text_english ?? "",
            text_ar: c.text_ar ?? c.text_arabic ?? "",
          })),
          correct_index: q.correct_index,
          explanation_ar: q.explanation_ar ?? q.explanation ?? "",
        })));
        return;
      }

      // Fallback to live AI generation
      const { data, error } = await supabase.functions.invoke("grammar-drill", {
        body: { category: cat, difficulty, dialect: activeDialect },
      });
      if (error) throw error;
      if (data?.questions) {
        setQuestions(data.questions);
      } else {
        throw new Error("No questions returned");
      }
    } catch (e) {
      console.error(e);
      setFailedCategory(cat);
      setCategory(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAnswer = (index: number) => {
    if (selectedAnswer !== null) return;
    setSelectedAnswer(index);
    const correct = index === questions[currentIndex].correct_index;
    if (correct) {
      setScore((s) => s + 1);
    }
    setOutcomes((prev) => [...prev, correct]);
  };

  const nextQuestion = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((i) => i + 1);
      setSelectedAnswer(null);
    } else {
      setShowResult(true);
      finishDrill();
    }
  };

  /**
   * Send the round's answers to the mastery ladder.
   *
   * Until this existed the score was rendered on the results screen and thrown
   * away: nothing knew which structures the learner kept missing, so the next
   * drill was generated as if they'd never answered a question.
   */
  const finishDrill = () => {
    if (submittedRef.current || !category || outcomes.length === 0) return;
    submittedRef.current = true;
    recordOutcome.mutate({
      category,
      categoryLabel: GRAMMAR_CATEGORIES.find((c) => c.id === category)?.label,
      dialect: activeDialect,
      outcomes,
    });
  };

  const resetDrill = () => {
    // Left on purpose, so there is nothing to resume.
    localStorage.removeItem('session_grammar_drills');
    setCategory(null);
    setQuestions([]);
    setCurrentIndex(0);
    setSelectedAnswer(null);
    setScore(0);
    setShowResult(false);
    setOutcomes([]);
    submittedRef.current = false;
  };

  if (!isAuthenticated) {
    return (
      <AppShell>
        <div className="mb-3 empty:hidden"><PageCorner /></div>
        <PageHeader section="قواعد" title="تمارين القواعد" word="Grammar" />
        <EmptyState
          title="سجّل الدخول للتدرب على القواعد"
          action={<Button onClick={() => navigate("/auth")}>تسجيل الدخول</Button>}
        />
      </AppShell>
    );
  }

  // Results screen
  if (showResult) {
    const pct = Math.round((score / questions.length) * 100);
    return (
      <AppShell>
        <ExerciseSummary
          title="أنهيت التمرين!"
          figure={`${pct}%`}
          caption={`${score} من ${questions.length} صحيحة`}
          note={
            pct >= 80
              ? "ممتاز! هذه القاعدة واضحة لك."
              : pct >= 50
                ? "جيد. جولة أخرى تثبّت القاعدة."
                : "هذه القاعدة تحتاج تدريباً أكثر. اقرأ الشرح بعد كل سؤال."
          }
          actions={
            <>
              <Button variant="outline" onClick={resetDrill}>تمرين جديد</Button>
              <Button onClick={() => fetchDrill(category!)}>إعادة</Button>
            </>
          }
        >
          {/* The round's standing after this attempt, not just this attempt.
              Shown only once the write has landed — claiming a new strength
              before it saves would be a lie the next page load contradicts. */}
          {resultCategory?.strengthLabel && !recordOutcome.isPending && (
            <dl className="flex items-baseline justify-between gap-4 border-y border-border py-3 text-[15px] leading-7">
              <dt>{resultCategory.labelAr}</dt>
              <dd className="text-end text-muted-foreground">
                <span className="block font-semibold text-foreground">{resultCategory.strengthLabel}</span>
                <span className="block text-[13px] leading-5">{`${resultCategory.mastery?.correct} من ${resultCategory.mastery?.exposures} في كل تمارينك`}</span>
              </dd>
            </dl>
          )}
        </ExerciseSummary>
      </AppShell>
    );
  }

  // Active question
  if (questions.length > 0 && !isLoading) {
    const q = questions[currentIndex];
    const right = selectedAnswer === q.correct_index;
    return (
      <AppShell>
        <SessionFrame
          className="min-h-0"
          onExit={resetDrill}
          position={currentIndex + 1}
          total={questions.length}
          meta={`سؤال ${currentIndex + 1} من ${questions.length} · ${score} صحيحة`}
          trailing={
            <button
              type="button"
              aria-pressed={showArabic}
              aria-label="أظهر العربية"
              onClick={() => setShowArabic((v) => !v)}
              className={cn(
                "grid h-11 w-11 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                showArabic ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              <Languages className="h-5 w-5" aria-hidden />
            </button>
          }
          action={
            answered && (
              <div className="space-y-4">
                <div>
                  <QuizVerdict correct={right}>{right ? "إجابة صحيحة" : "الإجابة الصحيحة هي المظللة بالأخضر"}</QuizVerdict>
                  <p dir="rtl" lang="ar" data-no-translate className="mt-2 border-t border-border pt-3 font-arabic text-[17px] leading-8">
                    {q.explanation_ar}
                  </p>
                </div>
                <Button size="lg" onClick={nextQuestion} className="w-full">
                  {currentIndex < questions.length - 1 ? "التالي" : "النتائج"}
                </Button>
              </div>
            )
          }
        >
          <div data-no-translate>
            <p dir="auto" className="text-[13px] leading-5 text-muted-foreground">{q.grammar_point}</p>
            <p dir="ltr" lang="en" className="mt-1 font-english text-2xl font-semibold leading-9">{q.question}</p>
            {showArabic && (
              <p dir="rtl" lang="ar" className="mt-1 font-arabic text-[15px] leading-7 text-muted-foreground">{q.question_ar}</p>
            )}
          </div>
          <div className="mt-5 space-y-2">
            {q.choices.map((choice, i) => (
              <AnswerChoice
                key={i}
                gloss={showArabic ? choice.text_ar : undefined}
                answered={answered}
                isAnswer={i === q.correct_index}
                isPicked={i === selectedAnswer}
                onPick={() => handleAnswer(i)}
              >
                {choice.text}
              </AnswerChoice>
            ))}
          </div>
        </SessionFrame>
      </AppShell>
    );
  }

  /** The rule's English name, for a learner who meets it in class or a book. */
  const englishName = (label: string) =>
    language === "en" ? null : <span dir="ltr" lang="en" className="inline-block font-english">{label}</span>;

  // Category selection
  return (
    <AppShell wide>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="قواعد"
        title="تمارين القواعد"
        word="Grammar"
        subtitle="تدرّب على قواعد الإنجليزية التي تتعثر فيها"
        hint={PAGE_HINTS["grammar-drills"]}
      />
      <LevelPicker value={difficulty} onChange={setDifficulty} className="md:max-w-md" />

      {isLoading ? (
        <LoadingPanel task="grammarDrill" variant="inline" />
      ) : (
        <>
          {failedCategory && (
            <LoadFailed
              variant="inline"
              title="تعذّرت كتابة التمرين"
              onRetry={() => fetchDrill(failedCategory)}
            />
          )}
          <div className="mt-5 grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
            {/* Where the ladder pays off: one concrete suggestion before the
                list. Absent when the learner is solid across the board. */}
            {focusCategory && (
              <BandTile
                size="lead"
                word={focusCategory.word}
                title={focusCategory.labelAr}
                badge="ابدأ بهذه"
                subtitle={
                  <>
                    {englishName(focusCategory.label)}
                    <span className="block">
                      {focusCategory.mastery
                        ? `أضعف قواعدك حتى الآن: ${focusCategory.accuracyPct}%`
                        : "لم تجرّبها بعد"}
                    </span>
                  </>
                }
                onClick={() => fetchDrill(focusCategory.id)}
              />
            )}
            <div className={cn("border-t border-border", !focusCategory && "lg:col-span-2")}>
              {categories.filter((cat) => cat !== focusCategory).map((cat) => (
                <WordRow
                  key={cat.id}
                  title={cat.labelAr}
                  subtitle={englishName(cat.label)}
                  // An untouched category says nothing rather than zero.
                  note={cat.strengthLabel}
                  meta={cat.strengthLabel ? `${cat.accuracyPct}%` : undefined}
                  word={cat.word}
                  onClick={() => fetchDrill(cat.id)}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
};

export default GrammarDrills;
