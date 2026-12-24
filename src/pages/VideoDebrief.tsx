import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RequireSubscription } from "@/components/subscription/RequireSubscription";
import { DebriefShadowCard } from "@/components/debrief/DebriefShadowCard";
import { GuidedSession } from "@/components/debrief/GuidedSession";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDiscoverVideo } from "@/hooks/useDiscoverVideos";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { SessionPlanError, useDebriefPlan, useDebriefWordReview } from "@/hooks/useVideoDebrief";
import { useDialect } from "@/contexts/DialectContext";
import { resolveDiscoverVideoAudioUrl } from "@/lib/vocabularyAudioContext";
import {
  STEP_LABELS,
  wordsToReview,
  type DebriefPlan,
  type DebriefStep,
  type QuizItem,
  type SessionItem,
  type WireMessage,
} from "@/lib/videoDebrief";

/**
 * The post-video debrief: a guided conversation with the tutor about a clip
 * the learner has just watched, in English pitched at their level.
 *
 * The arc: the gist, a few comprehension questions, a quiz on the words the
 * learner saved or looked up, one or two lines to say aloud, their own
 * questions, a recap. The session engine is `GuidedSession`, shared with the
 * daily recap; this page supplies the plan, the shadowing clip and the
 * summary.
 */

function SessionSummary({ plan, items, videoId }: { plan: DebriefPlan; items: SessionItem<DebriefStep>[]; videoId: string }) {
  const quiz = items.find((item): item is Extract<SessionItem<DebriefStep>, { kind: "quiz" }> => item.kind === "quiz");
  const review = wordsToReview(plan.quiz, quiz?.outcomes);
  const rescheduled = plan.quiz.some((q) => q.vocabularyId) && Boolean(quiz?.outcomes);
  return (
    <div className="rounded-3xl bg-card p-5" data-testid="debrief-summary">
      <h2 className="font-heading text-title font-semibold text-foreground">انتهت الجلسة</h2>
      {review.length > 0 ? (
        <p className="mt-1 text-[15px] leading-7 text-muted-foreground">
          واصل العمل على:{" "}
          {review.map((q, i) => (
            <span key={q.english}>
              {i > 0 && "، "}
              <span dir="ltr" lang="en" data-no-translate className="font-english text-foreground">
                {q.english}
              </span>{" "}
              <span data-no-translate>({q.arabic})</span>
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-1 text-[15px] leading-7 text-muted-foreground">أحسنت، لا شيء يحتاج إلى مراجعة.</p>
      )}
      {rescheduled && (
        <p className="mt-1 text-[13px] leading-6 text-muted-foreground">إجاباتك على الكلمات المحفوظة تُحسب مراجعةً في «كلماتي».</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link to={`/discover/${videoId}`}>عُد إلى المقطع</Link>
        </Button>
        {review.some((q) => q.vocabularyId) && (
          <Button asChild variant="outline">
            <Link to="/review/my-words">راجع كلماتي</Link>
          </Button>
        )}
        <Button asChild>
          <Link to="/discover">شاهد مقطعاً آخر</Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * The server's refusal, shown even when the client believed the learner had
 * access (a lapsed subscription the client has not noticed yet, say).
 * `RequireSubscription` alone would render nothing in that case.
 */
function DebriefPaywall({ message }: { message?: string }) {
  return (
    <div className="mx-auto max-w-sm px-4 py-16 text-center" data-testid="debrief-paywall">
      <p className="text-[17px] leading-8 text-foreground">{message ?? "مراجعة المقطع مع المعلّم متاحة في الخطط المدفوعة."}</p>
      <Button asChild className="mt-4">
        <Link to="/pricing">اطّلع على الخطط</Link>
      </Button>
    </div>
  );
}

function DebriefSession({ videoId }: { videoId: string }) {
  const { activeDialect } = useDialect();
  const plan = useDebriefPlan(videoId);
  const { data: video } = useDiscoverVideo(videoId);
  const reviewWord = useDebriefWordReview();
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  // The native audio for the shadowing cards' acoustic score, when the video has one.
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

  const chatBody = useCallback(
    (step: DebriefStep, messages: WireMessage[]) => ({ action: "chat", videoId, dialect: activeDialect, step, messages }),
    [videoId, activeDialect],
  );

  const answerWord = useCallback(
    (quizItem: QuizItem, correct: boolean) => {
      if (!quizItem.vocabularyId) return;
      // The quiz goes on; a review that did not save is not worth interrupting it for.
      reviewWord(quizItem, correct).catch(() => {});
    },
    [reviewWord],
  );

  if (plan.isLoading) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-16 text-center" data-testid="debrief-preparing">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        <p className="text-[17px] leading-8">نجهّز جلستك…</p>
        <p className="max-w-xs text-[13px] leading-6 text-muted-foreground">
          في أول مرة يُراجَع فيها مقطع، يقرؤه المعلّم من أوله إلى آخره. يستغرق ذلك لحظة، مرة واحدة.
        </p>
      </div>
    );
  }

  if (plan.error || !plan.data) {
    const error = plan.error instanceof SessionPlanError ? plan.error : null;
    if (error?.code === "subscription_required" || error?.status === 403) return <DebriefPaywall />;
    return (
      <div className="mx-auto max-w-sm px-4 py-16 text-center" data-testid="debrief-error">
        <p className="text-[17px] leading-8 text-foreground">{error?.message ?? "تعذّر تجهيز الجلسة."}</p>
        <div className="mt-4 flex justify-center gap-2">
          {error?.code !== "no_transcript" && error?.status !== 404 && (
            <Button variant="outline" onClick={() => plan.refetch()}>
              أعد المحاولة
            </Button>
          )}
          <Button asChild>
            <Link to={`/discover/${videoId}`}>عُد إلى المقطع</Link>
          </Button>
        </div>
      </div>
    );
  }

  const planData = plan.data;
  return (
    <GuidedSession
      functionName="video-debrief"
      chatBody={chatBody}
      steps={planData.steps}
      labels={STEP_LABELS}
      quiz={planData.quiz}
      shadowCount={planData.shadow.length}
      onAnswer={answerWord}
      renderShadow={(lineIndex, outcome, onDone) => {
        const line = planData.shadow[lineIndex];
        if (!line) return null;
        return <DebriefShadowCard line={line} video={video ?? null} audioUrl={audioUrl} outcome={outcome} onDone={onDone} />;
      }}
      renderSummary={(items) => <SessionSummary plan={planData} items={items} videoId={videoId} />}
      paywall={<DebriefPaywall />}
      testIdPrefix="debrief"
    />
  );
}

const VideoDebrief = () => {
  const { videoId = "" } = useParams<{ videoId: string }>();
  const { data: video } = useDiscoverVideo(videoId);
  useDocumentTitle(video?.title ? `راجع المقطع · ${video.title}` : "راجع المقطع");

  // The page is itself a tutor chat; what the Ask AI panel sees is which clip.
  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Video debrief",
        summary: "A guided tutor session going over a clip the learner just watched: gist, questions, word quiz, shadowing.",
        content: video?.title ? `Clip: ${video.title}` : undefined,
      }),
      [video?.title],
    ),
  );

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col bg-background">
      <header className="flex items-center gap-2 border-b border-border px-2 py-2">
        <Button asChild variant="ghost" size="icon" aria-label="عُد إلى المقطع">
          <Link to={`/discover/${videoId}`}>
            <ArrowRight className="h-5 w-5" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="font-sans text-lg font-semibold leading-7 text-foreground">راجع المقطع</h1>
          {video?.title && (
            <p data-no-translate dir="auto" className="truncate text-[13px] leading-5 text-muted-foreground">
              {video.title}
            </p>
          )}
        </div>
      </header>
      <RequireSubscription feature="video_debrief">
        <DebriefSession videoId={videoId} />
      </RequireSubscription>
    </div>
  );
};

export default VideoDebrief;
