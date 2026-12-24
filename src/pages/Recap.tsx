import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, RotateCcw } from "lucide-react";
import { IconBack } from "@/components/shared/DirectionalIcon";
import { Button } from "@/components/ui/button";
import { RequireSubscription } from "@/components/subscription/RequireSubscription";
import { DebriefShadowCard } from "@/components/debrief/DebriefShadowCard";
import { GuidedSession } from "@/components/debrief/GuidedSession";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDiscoverVideo } from "@/hooks/useDiscoverVideos";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useAddXP } from "@/hooks/useGamification";
import { useCompleteRecap, useRecapPlan } from "@/hooks/useRecap";
import { SessionPlanError, useDebriefWordReview } from "@/hooks/useVideoDebrief";
import { markTaskCompletedToday } from "@/lib/todayCompletion";
import { resolveDiscoverVideoAudioUrl } from "@/lib/vocabularyAudioContext";
import {
  RECAP_STEP_LABELS,
  RECAP_TASK_ID,
  RECAP_XP,
  recapClock,
  recapOutcome,
  recapTitle,
  windowLabel,
  type RecapItem,
  type RecapPlan,
  type RecapShadowLine,
  type RecapStep,
} from "@/lib/recap";
import { wordsToReview, type QuizItem, type ShadowOutcome, type WireMessage } from "@/lib/videoDebrief";

/**
 * The daily recap: a guided conversation with the tutor over what the
 * learner did yesterday (or, when yesterday was empty, over the last week).
 *
 * The same session as the post-video debrief (`GuidedSession`) over a
 * different set of steps: your day, tell it back, your words, fix a slip, say
 * it, recap. The tutor's knowledge of the learner's day is the plan the
 * server built from the database; this page only ever sends which step and
 * what was said.
 */

/** Whether the learner answered anything: a message, the quiz, or a line said. */
function tookPart(items: RecapItem[]): boolean {
  return items.some(
    (item) =>
      item.kind === "learner" ||
      (item.kind === "quiz" && Boolean(item.outcomes?.length)) ||
      (item.kind === "shadow" && item.outcome?.score != null),
  );
}

function SessionSummary({ plan, items }: { plan: RecapPlan; items: RecapItem[] }) {
  const quiz = items.find((item): item is Extract<RecapItem, { kind: "quiz" }> => item.kind === "quiz");
  const review = wordsToReview(plan.quiz, quiz?.outcomes);
  const rescheduled = plan.quiz.some((q) => q.vocabularyId) && Boolean(quiz?.outcomes);
  return (
    <div className="rounded-3xl bg-card p-5" data-testid="recap-summary">
      <p className="font-semibold text-foreground">انتهت المراجعة</p>
      {review.length > 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">
          واصل العمل على:{" "}
          {review.map((q, i) => (
            <span key={q.english}>
              {i > 0 && "، "}
              <span dir="ltr" lang="en" className="font-english">
                {q.english}
              </span>{" "}
              ({q.arabic})
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">أحسنت، لم يفُتك شيء من {windowLabel(plan.windowDays)}.</p>
      )}
      {rescheduled && (
        <p className="mt-1 text-xs text-muted-foreground">إجاباتك على الكلمات المحفوظة تُحسب مراجعةً في «كلماتي».</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/today">عُد إلى اليوم</Link>
        </Button>
        {review.some((q) => q.vocabularyId) && (
          <Button asChild variant="outline" size="sm">
            <Link to="/review/my-words">راجع كلماتي</Link>
          </Button>
        )}
        <Button asChild size="sm">
          <Link to="/discover">شاهد شيئاً جديداً</Link>
        </Button>
      </div>
    </div>
  );
}

/** The server's refusal, shown even when the client believed the learner had access. */
function RecapPaywall() {
  return (
    <div className="mx-auto max-w-sm px-4 py-16 text-center" data-testid="recap-paywall">
      <p className="text-sm text-foreground">مراجعة يومك مع المعلّم متاحة في الخطط المدفوعة.</p>
      <Button asChild size="sm" className="mt-4">
        <Link to="/pricing">اطّلع على الخطط</Link>
      </Button>
    </div>
  );
}

/** One line to shadow, with the audio of the video it was said in. */
function RecapShadowCard({
  line,
  outcome,
  onDone,
}: {
  line: RecapShadowLine;
  outcome?: ShadowOutcome;
  onDone: (outcome: ShadowOutcome) => void;
}) {
  const { data: video } = useDiscoverVideo(line.videoId);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!video) return;
    let cancelled = false;
    resolveDiscoverVideoAudioUrl(video)
      .then((url) => {
        if (!cancelled) setAudioUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [video]);
  return <DebriefShadowCard line={line} video={video ?? null} audioUrl={audioUrl} outcome={outcome} onDone={onDone} />;
}

function RecapSession() {
  const plan = useRecapPlan();
  useDocumentTitle(plan.data ? recapTitle(plan.data.windowDays) : undefined);
  const reviewWord = useDebriefWordReview();
  const complete = useCompleteRecap();
  const addXp = useAddXP();

  const dialect = plan.data?.dialect;
  // Every turn asks about the plan's day, so a session that runs past
  // midnight keeps talking about the recap it started.
  const planDate = plan.data?.date;
  const chatBody = useCallback(
    (step: RecapStep, messages: WireMessage[]) => ({
      action: "chat",
      dialect,
      ...recapClock(),
      ...(planDate ? { localDate: planDate } : {}),
      step,
      messages,
    }),
    [dialect, planDate],
  );
  const firstTime = plan.data?.status !== "completed";

  const answerWord = useCallback(
    (quizItem: QuizItem, correct: boolean) => {
      if (!quizItem.vocabularyId) return;
      // The quiz goes on; a review that did not save is not worth interrupting it for.
      reviewWord(quizItem, correct).catch(() => {});
    },
    [reviewWord],
  );

  const finish = useCallback(
    (items: RecapItem[], done: ReadonlySet<RecapStep>) => {
      markTaskCompletedToday(RECAP_TASK_ID);
      // A completion that did not save costs the strip one day of knowing,
      // never the learner their recap.
      complete.mutate({ outcome: recapOutcome(items, done), localDate: planDate }, { onError: () => {} });
      // XP once a day, and only for a session the learner took part in:
      // clicking through the steps, or a replay, earns nothing.
      if (firstTime && tookPart(items)) addXp.mutate({ amount: RECAP_XP, reason: "recap" }, { onError: () => {} });
    },
    [complete, addXp, planDate, firstTime],
  );

  if (plan.isLoading) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-16 text-center" data-testid="recap-preparing">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">نقرأ ملاحظاتك…</p>
        <p className="max-w-xs text-xs text-muted-foreground">
          يراجع المعلّم ما شاهدته وحفظته وتدرّبت عليه. المقطع الذي لم يُراجَع من قبل يحتاج لحظة أطول.
        </p>
      </div>
    );
  }

  if (plan.error || !plan.data) {
    const error = plan.error instanceof SessionPlanError ? plan.error : null;
    if (error?.code === "subscription_required" || error?.status === 403) return <RecapPaywall />;
    const nothing = error?.code === "nothing_to_recap";
    return (
      <div className="mx-auto max-w-sm px-4 py-16 text-center" data-testid="recap-error">
        <p className="text-sm text-foreground">{error?.message ?? "تعذّر تجهيز المراجعة."}</p>
        <div className="mt-4 flex justify-center gap-2">
          {!nothing && (
            <Button variant="outline" size="sm" onClick={() => plan.refetch()}>
              <RotateCcw className="me-1.5 h-3.5 w-3.5" />
              أعد المحاولة
            </Button>
          )}
          <Button asChild size="sm">
            <Link to={nothing ? "/discover" : "/today"}>{nothing ? "شاهد مقطعاً" : "عُد إلى اليوم"}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const planData = plan.data;
  return (
    <GuidedSession
      functionName="daily-recap"
      chatBody={chatBody}
      steps={planData.steps}
      labels={RECAP_STEP_LABELS}
      quiz={planData.quiz}
      shadowCount={planData.shadow.length}
      onAnswer={answerWord}
      renderShadow={(lineIndex, outcome, onDone) => {
        const line = planData.shadow[lineIndex];
        if (!line) return null;
        return <RecapShadowCard line={line} outcome={outcome} onDone={onDone} />;
      }}
      renderSummary={(items) => <SessionSummary plan={planData} items={items} />}
      onFinish={finish}
      paywall={<RecapPaywall />}
      banner={
        planData.status === "completed" ? (
          <p
            className="rounded-2xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
            data-testid="recap-already-done"
          >
            راجعت {windowLabel(planData.windowDays)} اليوم. لا بأس بالإعادة، فالمعلّم لا يتذكّر شيئاً من المرة الأولى.
          </p>
        ) : null
      }
      testIdPrefix="recap"
    />
  );
}

const Recap = () => {
  useDocumentTitle("مراجعتك");

  // The page is itself a tutor chat; what the Ask AI panel sees is that.
  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Daily recap",
        summary: "A guided tutor session going over what the learner watched, saved and got wrong yesterday or this week.",
      }),
      [],
    ),
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="flex items-center gap-2 border-b border-border px-2 py-2">
        <Button asChild variant="ghost" size="icon" className="h-11 w-11" aria-label="عُد إلى اليوم">
          <Link to="/today">
            <IconBack className="h-5 w-5" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-base font-semibold text-foreground">مراجعتك</h1>
          <p className="truncate text-xs text-muted-foreground">ما فعلته، تراجعه مع المعلّم</p>
        </div>
      </header>
      <RequireSubscription feature="daily_recap">
        <RecapSession />
      </RequireSubscription>
    </div>
  );
};

export default Recap;
