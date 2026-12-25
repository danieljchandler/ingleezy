import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { ClipMomentPlayer } from "@/components/clips/ClipMomentPlayer";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { Button } from "@/components/ui/button";
import { useLessonClips } from "@/hooks/useLessonClips";
import type { TopicWithWords } from "@/hooks/useTopic";
import { lessonScore, type LessonResults } from "@/lib/courseLesson";
import { JOIN_PATH } from "@/lib/joinLink";
import type { LessonContent } from "@/lib/lessonContent";
import { ArabicText } from "./ArabicText";
import { SayButton } from "./SayButton";

interface LessonFinishProps {
  lesson: TopicWithWords;
  content: LessonContent;
  results: LessonResults;
  /** The next lesson's id, when there is one. */
  nextLessonId: string | null;
  isAuthenticated: boolean;
  onRestart: () => void;
}

/** The end of a lesson: how it went, what to look at again, and where to use it. */
export function LessonFinish({ lesson, content, results, nextLessonId, isAuthenticated, onRestart }: LessonFinishProps) {
  const navigate = useNavigate();
  const { correct, total, percent } = lessonScore(results);
  const missed = lesson.words.filter((_, i) => results[`wordQuiz:${i}`] === false);
  const taught = useMemo(() => lesson.words.map((w) => w.word_english), [lesson.words]);
  const clips = useLessonClips(taught);

  return (
    <AppShell compact>
      <ExerciseSummary
        title={percent >= 80 ? "ممتاز!" : "أكملت الدرس"}
        figure={`${percent}%`}
        caption={`${correct} من ${total} صحيحة`}
        note={isAuthenticated ? "كلمات هذا الدرس صارت في مراجعتك، وستعود إليك قبل أن تنساها." : undefined}
        actions={
          <>
            <Button variant="outline" onClick={onRestart}>أعد الدرس</Button>
            {nextLessonId ? (
              <Button onClick={() => navigate(`/learn/${nextLessonId}`)}>الدرس التالي</Button>
            ) : (
              <Button onClick={() => navigate("/curriculum")}>العودة إلى المسار</Button>
            )}
          </>
        }
      >
        {!isAuthenticated && (
          <section className="rounded-[28px] bg-card p-5">
            <h2 className="text-lg font-semibold leading-8">احفظ هذا الدرس</h2>
            <p className="mt-1 text-[15px] leading-7 text-muted-foreground">أنشئ حساباً مجانياً، فتجد درسك مكتملاً وكلماته في مراجعتك.</p>
            <Button className="mt-4 min-h-12 w-full bg-accent text-accent-foreground hover:bg-accent/90" onClick={() => navigate(JOIN_PATH)}>أنشئ حساباً لتكمل</Button>
          </section>
        )}
        {missed.length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-semibold leading-7">انظر إليها مرة أخرى</h2>
            <ul data-no-translate className="mt-1 border-t border-border">
              {missed.map((word) => (
                <li key={word.id} dir="ltr" className="flex items-center gap-2 border-b border-border py-1.5">
                  <span lang="en" className="min-w-0 flex-1 text-start font-english text-[17px] font-semibold leading-7">{word.word_english}</span>
                  <span dir="rtl" lang="ar" className="font-arabic text-[15px] leading-7 text-muted-foreground">{word.word_arabic}</span>
                  <SayButton text={word.word_english.replace(/…/g, "")} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="mt-6">
          <h2 className="text-lg font-semibold leading-7">جرّبها اليوم</h2>
          <ul data-no-translate dir="rtl" lang="ar" className="mt-1 list-disc space-y-1 ps-5 text-[16px] leading-8">
            {content.tryIt.map((task) => <li key={task}><ArabicText>{task}</ArabicText></li>)}
          </ul>
        </section>
        {clips.length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-semibold leading-7">اسمعها من الناس</h2>
            <p className="text-[15px] leading-7 text-muted-foreground">مقاطع حقيقية يقول فيها أحدهم شيئاً تعلّمته الآن.</p>
            <ul className="mt-3 space-y-6">
              {clips.map(({ taught: phrase, video, moment }) => (
                <li key={video.id}>
                  <p data-no-translate dir="ltr" lang="en" className="mb-2 text-start font-english text-[17px] font-semibold leading-7">{phrase}</p>
                  <ClipMomentPlayer video={video} moment={moment} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </ExerciseSummary>
    </AppShell>
  );
}
