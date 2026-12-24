import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BandTile, toneAt } from "@/components/caption";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { TakeHistory } from "@/components/monologue/TakeHistory";
import { TakeRecorder } from "@/components/monologue/TakeRecorder";
import { TakeResult } from "@/components/monologue/TakeResult";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { MONOLOGUE_ATTEMPTS_KEY, useMonologueAttempts } from "@/hooks/useMonologueAttempts";
import { useMonologueRecorder, type TakeEnd } from "@/hooks/useMonologueRecorder";
import { useUserLevel } from "@/hooks/useUserLevel";
import { blobToBase64 } from "@/lib/blobToBase64";
import { callLearnerTool, LearnerToolError } from "@/lib/learnerTools";
import { aimSeconds, MAX_TAKE_SECONDS, promptsFor, type MonologuePrompt, type MonologueResult } from "@/lib/monologueTasks";
import { PAGE_HINTS } from "@/lib/pageHints";
import { markTaskCompletedToday } from "@/lib/todayCompletion";

const sayWhy = (err: unknown) => {
  if (!(err instanceof LearnerToolError)) console.error(err);
  // The daily limit has shown its own message by now.
  if (err instanceof LearnerToolError && err.code === "daily_limit_reached") return;
  toast.error(err instanceof LearnerToolError ? err.message : "تعذّر تحليل التسجيل. حاول مرة أخرى.");
};

/** Talk for a minute: pick a question, answer it aloud, see the figures, say it again better. */
const Monologue = () => {
  const { activeDialect } = useDialect();
  const { placementLevel } = useUserLevel();
  const queryClient = useQueryClient();
  const attempts = useMonologueAttempts();
  const recorder = useMonologueRecorder();

  const [page, setPage] = useState(0);
  const [own, setOwn] = useState<MonologuePrompt[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [prompt, setPrompt] = useState<MonologuePrompt | null>(null);
  const [scoring, setScoring] = useState(false);
  const [take, setTake] = useState<{ result: MonologueResult; before: unknown } | null>(null);
  /** A take that could not be sent, so a dropped connection does not cost the minute. */
  const [unsent, setUnsent] = useState<{ blob: Blob; durationMs: number } | null>(null);
  /** The latest figures for each question this visit; the saved ones may still be loading. */
  const latest = useRef(new Map<string, unknown>());

  const prompts = own ?? promptsFor(placementLevel, page);
  const aim = aimSeconds(placementLevel);

  usePageAiContext(
    useMemo(
      () =>
        prompt && {
          kind: "page" as const,
          title: "Talk for a minute",
          summary: "The learner answers one question aloud in English and gets their fluency figures and corrections.",
          content: [
            `Question: ${prompt.question_en}`,
            take && `They said: ${take.result.transcript}`,
            take?.result.feedback?.better_version && `Better version shown: ${take.result.feedback.better_version}`,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      [prompt, take],
    ),
  );

  const choose = (next: MonologuePrompt | null) => {
    setPrompt(next);
    setTake(null);
    setUnsent(null);
    window.scrollTo({ top: 0 });
  };

  const askForOwn = async () => {
    setAsking(true);
    try {
      const { prompts: fresh } = await callLearnerTool<{ prompts: MonologuePrompt[] }>("monologue_prompts", {
        dialect: activeDialect,
        cefr: placementLevel ?? undefined,
      });
      setOwn(fresh);
    } catch (err) {
      sayWhy(err);
    } finally {
      setAsking(false);
    }
  };

  const score = async (question: string, blob: Blob, durationMs: number) => {
    setScoring(true);
    setUnsent(null);
    try {
      const result = await callLearnerTool<MonologueResult>("score_monologue", {
        audioBase64: await blobToBase64(blob),
        mimeType: blob.type,
        durationMs,
        question,
        dialect: activeDialect,
        cefr: placementLevel ?? undefined,
      });
      const before =
        latest.current.get(question) ??
        attempts.data?.find((a) => a.prompt_text === question && a.id !== result.attemptId)?.metrics ??
        null;
      latest.current.set(question, result.metrics);
      setTake({ result, before });
      markTaskCompletedToday("speaking");
      void queryClient.invalidateQueries({ queryKey: [MONOLOGUE_ATTEMPTS_KEY] });
      window.scrollTo({ top: 0 });
    } catch (err) {
      sayWhy(err);
      // Silence will be silence again; anything else is worth another try.
      if (!(err instanceof LearnerToolError && ["no_speech", "daily_limit_reached"].includes(err.code))) {
        setUnsent({ blob, durationMs });
      }
    } finally {
      setScoring(false);
    }
  };

  const record = (question: string) => {
    setTake(null);
    setUnsent(null);
    void recorder.start({
      maxDurationMs: MAX_TAKE_SECONDS * 1000,
      onComplete: (blob: Blob | null, _why: TakeEnd, durationMs: number) => {
        if (blob) void score(question, blob, durationMs);
        else toast.error("لم نسمعك. اقترب من الميكروفون وحاول مرة أخرى.");
      },
    });
  };

  const busy = recorder.isRecording || scoring;

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader section="تحدّث" title="تكلّم دقيقة" word="Monologue" hint={PAGE_HINTS["monologue"]} />

      {!prompt ? (
        <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
          <section aria-labelledby="pick-question">
            <h2 id="pick-question" className="text-subtitle font-semibold">
              اختر سؤالاً وأجب عنه بصوتك
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {prompts.map((option, i) => (
                <BandTile
                  key={option.question_en}
                  title={option.topic_ar}
                  subtitle={<span data-no-translate>{option.question_ar}</span>}
                  word={option.topic_en}
                  // One red block: the first. The rest alternate the quiet two.
                  tone={i === 0 ? "red" : toneAt(1 + ((i - 1) % 2))}
                  onClick={() => choose(option)}
                />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setOwn(null);
                  setPage((n) => n + 1);
                }}
              >
                أسئلة أخرى
              </Button>
              <Button variant="outline" disabled={asking} onClick={() => void askForOwn()}>
                {asking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                أسئلة عن اهتماماتي
              </Button>
            </div>
          </section>
          <TakeHistory attempts={attempts.data} isError={attempts.isError} onRetry={() => void attempts.refetch()} />
        </div>
      ) : (
        <div className="mx-auto grid max-w-2xl gap-8 lg:max-w-none lg:grid-cols-[2fr_3fr] lg:items-start">
          <div className="space-y-6 lg:sticky lg:top-6">
            <section aria-labelledby="the-question">
              <p className="text-[13px] leading-6 text-muted-foreground">{prompt.topic_ar}</p>
              <h2 id="the-question" dir="ltr" lang="en" className="font-english text-title font-semibold">
                {prompt.question_en}
              </h2>
              <p data-no-translate className="mt-1 text-[15px] leading-7 text-muted-foreground">
                {prompt.question_ar}
              </p>
              {prompt.starters.length > 0 && !take && (
                <>
                  <h3 className="mt-5 text-[13px] leading-6 text-muted-foreground">يمكنك أن تبدأ هكذا</h3>
                  <ul dir="ltr" lang="en" className="mt-1 border-t border-border font-english">
                    {prompt.starters.map((starter) => (
                      <li key={starter} className="border-b border-border py-2.5 text-lg leading-7">
                        {starter}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            {take && (
              <div className="flex flex-wrap gap-3">
                <Button size="lg" onClick={() => setTake(null)}>
                  قلها مرة أخرى
                </Button>
                <Button size="lg" variant="outline" onClick={() => choose(null)}>
                  سؤال آخر
                </Button>
              </div>
            )}
          </div>

          {take ? (
            <TakeResult result={take.result} before={take.before} />
          ) : (
            <div className="space-y-4">
              <div className="rounded-[28px] bg-card p-6">
                <TakeRecorder key={prompt.question_en} recorder={recorder} aim={aim} scoring={scoring} onStart={() => record(prompt.question_en)} />
                {unsent && !busy && (
                  <div role="alert" className="mt-5 border-t border-border pt-4 text-center">
                    <p className="text-[15px] leading-7">تسجيلك محفوظ هنا ولم يصل بعد.</p>
                    <Button
                      variant="outline"
                      className="mt-2"
                      onClick={() => void score(prompt.question_en, unsent.blob, unsent.durationMs)}
                    >
                      أرسله مرة أخرى
                    </Button>
                  </div>
                )}
              </div>
              {!busy && (
                <Button variant="ghost" onClick={() => choose(null)}>
                  اختر سؤالاً آخر
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
};

export default Monologue;
