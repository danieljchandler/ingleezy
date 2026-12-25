import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { SessionFrame } from "@/components/session/SessionFrame";
import { IconBack } from "@/components/shared/DirectionalIcon";
import { Button } from "@/components/ui/button";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useRecordGrammarOutcome } from "@/hooks/useGrammarMastery";
import { useLessonProgressFor, useUpsertLessonProgress } from "@/hooks/useLessonProgress";
import { useAllLessons } from "@/hooks/useLessons";
import { useSubmitReview, type WordReview } from "@/hooks/useReview";
import type { TopicWithWords } from "@/hooks/useTopic";
import { supabase } from "@/integrations/supabase/client";
import { clearContinue, recordContinue } from "@/lib/continueProgress";
import {
  lessonScore,
  lessonSteps,
  loadLessonDraft,
  saveLessonDraft,
  stepKey,
  type LessonDraft,
  type LessonResults,
} from "@/lib/courseLesson";
import { keepGuestLesson } from "@/lib/guestLessons";
import type { LessonContent } from "@/lib/lessonContent";
import { stopSaying } from "@/lib/lessonVoice";
import { ArabicText } from "./ArabicText";
import { ListenStep, QuestionStep, ScriptStep } from "./DialogueSteps";
import { ExerciseStep } from "./ExerciseStep";
import { LessonFinish } from "./LessonFinish";
import { GrammarStep, IntroStep, SoundStep, SpeakStep } from "./TeachSteps";
import { WordQuizStep, WordStep } from "./WordSteps";

interface CourseLessonProps {
  lesson: TopicWithWords;
  content: LessonContent;
}

/**
 * Finds where to start, then runs the lesson.
 *
 * The place on this device wins, since it also holds the answers so far. The
 * saved one covers another device. The runner mounts only once the place is
 * known, so it can never overwrite it with "screen 1".
 */
export function CourseLesson({ lesson, content }: CourseLessonProps) {
  const { user, loading: authLoading } = useAuth();
  const [draft] = useState(() => loadLessonDraft(lesson.id));
  const saved = useLessonProgressFor(lesson.id);
  const total = lessonSteps(content, lesson.words.length).length;

  if (!draft && (authLoading || (user && saved.isLoading))) {
    return (
      <AppShell compact>
        <LoadingPanel variant="page" />
      </AppShell>
    );
  }
  const remote = saved.data?.status === "in_progress" ? saved.data.last_word_index : 0;
  const start = draft ?? { step: remote, results: {} };
  return (
    <Runner
      lesson={lesson}
      content={content}
      start={{ ...start, step: Math.min(Math.max(0, Math.trunc(start.step)), total - 1) }}
    />
  );
}

function Runner({ lesson, content, start }: CourseLessonProps & { start: LessonDraft }) {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const submitReview = useSubmitReview();
  const upsertProgress = useUpsertLessonProgress();
  const recordGrammar = useRecordGrammarOutcome();
  const { data: lessons } = useAllLessons();

  const { words } = lesson;
  const steps = useMemo(() => lessonSteps(content, words.length), [content, words.length]);
  const [at, setAt] = useState(start.step);
  const [results, setResults] = useState<LessonResults>(start.results);
  /** What was picked on the screen in view: null until it is answered. */
  const [answer, setAnswer] = useState<{ correct: boolean; picked?: number | string } | null>(null);
  const [done, setDone] = useState(false);

  const step = steps[at];
  const key = stepKey(step);

  useEffect(() => {
    if (done) return;
    saveLessonDraft(lesson.id, { step: at, results });
  }, [done, lesson.id, at, results]);

  useEffect(() => {
    if (done) return;
    window.scrollTo({ top: 0 });
    recordContinue({
      kind: "lesson",
      route: `/learn/${lesson.id}`,
      title: lesson.name,
      subtitle: `الخطوة ${at + 1} من ${steps.length}`,
      dialect: activeDialect,
    });
    if (user) {
      upsertProgress.mutate({ lessonId: lesson.id, lastWordIndex: at, wordsSeen: at + 1, wordsTotal: steps.length });
    }
    // Once per screen, not on every new mutation object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, at, lesson.id, user?.id]);

  const answered = (correct: boolean, picked?: number | string) => {
    if (answer) return;
    setAnswer({ correct, picked });
    setResults((r) => ({ ...r, [key]: correct }));
    if (step.kind === "wordQuiz" && user) void review(words[step.index].id, correct);
  };

  /** The answer is also the word's first review, or its next. */
  const review = async (wordId: string, correct: boolean) => {
    try {
      const { data, error } = await supabase
        .from("word_reviews")
        .select("*")
        .eq("user_id", user!.id)
        .eq("word_id", wordId)
        .maybeSingle();
      if (error) throw error;
      await submitReview.mutateAsync({ wordId, rating: correct ? "good" : "again", currentReview: data as unknown as WordReview | null });
    } catch (err) {
      console.error("Failed to save the word's review:", err);
    }
  };

  const goTo = (next: number) => {
    stopSaying();
    setAnswer(null);
    setAt(next);
  };

  const advance = () => {
    if (step.kind === "practice" && step.index === content.grammar.practice.length - 1 && user) {
      recordGrammar.mutate({
        category: content.grammar.category,
        categoryLabel: content.grammar.title,
        dialect: activeDialect,
        outcomes: content.grammar.practice.flatMap((_, i) => (`practice:${i}` in results ? [results[`practice:${i}`]] : [])),
      });
    }
    if (at < steps.length - 1) {
      goTo(at + 1);
      return;
    }
    stopSaying();
    setDone(true);
    saveLessonDraft(lesson.id, null);
    clearContinue();
    if (user) {
      upsertProgress.mutate({
        lessonId: lesson.id,
        completed: true,
        wordsSeen: steps.length,
        wordsTotal: steps.length,
        score: lessonScore(results).percent,
      });
    } else {
      keepGuestLesson({
        lessonId: lesson.id,
        score: lessonScore(results).percent,
        total: steps.length,
        words: words.flatMap((w, i) => (`wordQuiz:${i}` in results ? [{ id: w.id, correct: results[`wordQuiz:${i}`] }] : [])),
        finishedAt: Date.now(),
      });
    }
  };

  if (done) {
    const place = lessons?.findIndex((l) => l.id === lesson.id) ?? -1;
    return (
      <LessonFinish
        lesson={lesson}
        content={content}
        results={results}
        nextLessonId={place >= 0 ? (lessons?.[place + 1]?.id ?? null) : null}
        isAuthenticated={isAuthenticated}
        onRestart={() => {
          setResults({});
          setDone(false);
          goTo(0);
        }}
      />
    );
  }

  const asks = step.kind === "question" || step.kind === "wordQuiz" || step.kind === "practice";
  const why = step.kind === "practice" ? content.grammar.practice[step.index].why : null;

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/curriculum")}
        position={at + 1}
        total={steps.length}
        meta={
          <>
            <span dir="ltr">{at + 1} / {steps.length}</span>
            <span data-no-translate>{` · ${lesson.name_arabic}`}</span>
          </>
        }
        trailing={
          at > 0 && !asks ? (
            <Button variant="ghost" size="icon" aria-label="الخطوة السابقة" onClick={() => goTo(at - 1)}>
              <IconBack aria-hidden />
            </Button>
          ) : undefined
        }
        action={!asks ? <Button size="lg" className="w-full" onClick={advance}>{at === 0 ? "ابدأ" : at === steps.length - 1 ? "أنهِ الدرس" : "تابع"}</Button> : undefined}
        feedback={
          answer ? (
            <div className="space-y-3">
              <QuizVerdict correct={answer.correct}>{answer.correct ? "صحيح!" : "ليس هذه المرة"}</QuizVerdict>
              {why && <p data-no-translate dir="rtl" lang="ar" className="text-center text-[15px] leading-7"><ArabicText>{why}</ArabicText></p>}
              <Button size="lg" className="w-full" onClick={advance}>تابع</Button>
            </div>
          ) : undefined
        }
      >
        <div key={key} className="mx-auto w-full max-w-xl">
          {step.kind === "intro" && <IntroStep lesson={lesson} content={content} />}
          {step.kind === "listen" && <ListenStep dialogue={content.dialogue} />}
          {step.kind === "question" && (
            <QuestionStep
              dialogue={content.dialogue}
              index={step.index}
              picked={typeof answer?.picked === "number" ? answer.picked : null}
              onPick={(option) => answered(option === content.dialogue.questions[step.index].answer, option)}
            />
          )}
          {step.kind === "script" && <ScriptStep dialogue={content.dialogue} />}
          {step.kind === "word" && <WordStep word={words[step.index]} />}
          {step.kind === "wordQuiz" && (
            <WordQuizStep
              word={words[step.index]}
              words={words}
              fromEnglish={step.index % 2 === 1}
              picked={typeof answer?.picked === "string" ? answer.picked : null}
              onPick={(id) => answered(id === words[step.index].id, id)}
            />
          )}
          {step.kind === "grammar" && <GrammarStep content={content} />}
          {step.kind === "practice" && (
            <ExerciseStep exercise={content.grammar.practice[step.index]} correct={answer?.correct ?? null} onAnswer={(ok) => answered(ok)} />
          )}
          {step.kind === "sound" && <SoundStep content={content} />}
          {step.kind === "speak" && <SpeakStep speak={content.speak} />}
        </div>
      </SessionFrame>
    </AppShell>
  );
}
