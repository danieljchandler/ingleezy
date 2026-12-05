import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, Loader2, Mic, RotateCcw, Send, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TinyMarkdown } from "@/components/shared/TinyMarkdown";
import { DebriefQuizCard } from "./DebriefQuizCard";
import { StepChecklist } from "./SessionChrome";
import { useVoiceAnswer } from "@/hooks/useVoiceAnswer";
import { streamChat, SseChatError } from "@/lib/sseChat";
import { showCapToast } from "@/lib/handleCapResponse";
import { cn } from "@/lib/utils";
import {
  hasOpenCard,
  nextStep,
  pendingCard,
  stripStepMarker,
  toWireMessages,
  type QuizItem,
  type QuizOutcome,
  type SessionItem,
  type ShadowOutcome,
  type WireMessage,
} from "@/lib/videoDebrief";

interface GuidedSessionProps<S extends string> {
  /** The edge function every chat turn streams from. */
  functionName: string;
  /** The request body for one tutor turn, given its step and the thread so far. */
  chatBody: (step: S, messages: WireMessage[]) => Record<string, unknown>;
  steps: readonly S[];
  labels: Record<S, string>;
  quiz: QuizItem[];
  /** How many lines the shadow step has. */
  shadowCount: number;
  renderShadow: (lineIndex: number, outcome: ShadowOutcome | undefined, onDone: (outcome: ShadowOutcome) => void) => ReactNode;
  /** Told about each quiz answer as it is given. */
  onAnswer?: (item: QuizItem, correct: boolean) => void;
  /** Shown once the last step is done. */
  renderSummary: (items: SessionItem<S>[]) => ReactNode;
  /** Called once, when the learner finishes the last step. */
  onFinish?: (items: SessionItem<S>[], done: ReadonlySet<S>) => void;
  /** What to show if the server refuses a turn for want of a plan. */
  paywall: ReactNode;
  /** A note above the thread. */
  banner?: ReactNode;
  /** `debrief` or `recap`: prefixes the test ids. */
  testIdPrefix: string;
}

/**
 * A guided tutor session: the post-video debrief and the daily recap.
 *
 * The session is a short arc of steps shown as a checklist across the top.
 * The tutor runs each step in the chat and says when its goal is met (a
 * marker the server tells it to append), which turns the skip button into
 * Continue; the learner can move on at any time regardless. The quiz and the
 * shadowing are cards inside the conversation, and what happens on them is
 * reported back to the tutor (`toWireMessages`) so it can react to the words
 * that were missed or the line that came out wrong.
 *
 * The tutor's knowledge of the video or the day is on the server; this
 * component only ever sends which step and what was said.
 */
export function GuidedSession<S extends string>({
  functionName,
  chatBody,
  steps,
  labels,
  quiz,
  shadowCount,
  renderShadow,
  onAnswer,
  renderSummary,
  onFinish,
  paywall,
  banner,
  testIdPrefix,
}: GuidedSessionProps<S>) {
  const [items, setItems] = useState<SessionItem<S>[]>([]);
  const itemsRef = useRef<SessionItem<S>[]>([]);
  const [step, setStep] = useState<S | null>(null);
  const [doneSteps, setDoneSteps] = useState<Set<S>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [failedStep, setFailedStep] = useState<S | null>(null);
  const [paywalled, setPaywalled] = useState(false);
  const [finished, setFinished] = useState(false);
  const [input, setInput] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);
  const startedRef = useRef(false);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const plan = { quiz, shadow: Array.from({ length: shadowCount }) };

  const newId = () => `item-${++idRef.current}`;
  const commit = useCallback((next: SessionItem<S>[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);
  const update = useCallback(
    (change: (prev: SessionItem<S>[]) => SessionItem<S>[]) => commit(change(itemsRef.current)),
    [commit],
  );

  // Leaving the page ends the turn in flight; nobody is there to read it.
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [items, finished]);

  const runTutor = useCallback(
    async (turnStep: S) => {
      const history = itemsRef.current;
      const id = newId();
      update((prev) => [...prev, { kind: "tutor", id, step: turnStep, text: "", streaming: true }]);
      setBusy(true);
      setFailedStep(null);
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;

      try {
        const full = await streamChat({
          functionName,
          body: chatBody(turnStep, toWireMessages(history)),
          signal: controller.signal,
          onDelta: (_delta, accumulated) =>
            update((prev) =>
              prev.map((item) =>
                item.id === id && item.kind === "tutor" ? { ...item, text: stripStepMarker(accumulated).text } : item,
              ),
            ),
        });
        const { text, done } = stripStepMarker(full);
        const after = itemsRef.current.map((item) =>
          item.id === id && item.kind === "tutor" ? { ...item, text, streaming: false } : item,
        );
        // A card the step still owes the learner comes first, even if the
        // tutor thought it had finished: the quiz is the point of that step.
        const card = pendingCard(turnStep, after, plan);
        const cardItem: SessionItem<S> | null =
          card?.kind === "quiz"
            ? { kind: "quiz", id: newId(), step: turnStep }
            : card?.kind === "shadow"
              ? { kind: "shadow", id: newId(), step: turnStep, lineIndex: card.lineIndex }
              : null;
        commit(cardItem ? [...after, cardItem] : after);
        if (done && !cardItem) setDoneSteps((prev) => new Set(prev).add(turnStep));
        setBusy(false);
      } catch (err) {
        // Keep whatever arrived; drop a turn that produced nothing.
        update((prev) =>
          prev
            .map((item) => (item.id === id && item.kind === "tutor" ? { ...item, streaming: false } : item))
            .filter((item) => !(item.id === id && item.kind === "tutor" && !item.text.trim())),
        );
        // A newer turn owns the busy flag now; leave it alone.
        if (abortRef.current !== controller) return;
        setBusy(false);
        if (controller.signal.aborted) return;
        if (err instanceof SseChatError) {
          if (err.status === 403) {
            setPaywalled(true);
            return;
          }
          if (err.status === 429) {
            const body = err.body as { message?: string; limit?: number; error?: string } | null;
            if (body?.message || body?.limit) showCapToast(body);
            else toast.error("المعلّم مشغول. حاول بعد لحظة.");
          } else if (err.status === 402) {
            toast.error("نفد رصيد الذكاء الاصطناعي");
          }
        }
        setFailedStep(turnStep);
      }
    },
    // `plan` is rebuilt from quiz and shadowCount, both fixed for a session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [functionName, chatBody, update, commit, quiz, shadowCount],
  );

  // Open the session.
  useEffect(() => {
    if (startedRef.current || steps.length === 0) return;
    startedRef.current = true;
    setStep(steps[0]);
    void runTutor(steps[0]);
  }, [steps, runTutor]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !step || busy) return;
    setInput("");
    update((prev) => [...prev, { kind: "learner", id: newId(), step, text: trimmed }]);
    void runTutor(step);
  };

  const advance = () => {
    // A card left open would hold the composer shut on every later step, and
    // its result would reach the tutor under the wrong step.
    if (!step || busy || hasOpenCard(itemsRef.current)) return;
    const done = new Set(doneSteps).add(step);
    setDoneSteps(done);
    const next = nextStep(steps, step);
    if (!next) {
      setFinished(true);
      onFinish?.(itemsRef.current, done);
      return;
    }
    setStep(next);
    void runTutor(next);
  };

  const finishQuiz = (itemId: string, outcomes: QuizOutcome[]) => {
    if (!step) return;
    update((prev) => prev.map((item) => (item.id === itemId && item.kind === "quiz" ? { ...item, outcomes } : item)));
    void runTutor(step);
  };

  const finishShadow = (itemId: string, outcome: ShadowOutcome) => {
    if (!step) return;
    update((prev) => prev.map((item) => (item.id === itemId && item.kind === "shadow" ? { ...item, outcome } : item)));
    void runTutor(step);
  };

  const voice = useVoiceAnswer(useCallback((text: string) => setInput((prev) => (prev ? `${prev} ${text}` : text)), []));

  if (paywalled) return <>{paywall}</>;

  const stepComplete = step ? doneSteps.has(step) : false;
  const following = step ? nextStep(steps, step) : null;
  const cardOpen = hasOpenCard(items);

  return (
    <div className="flex flex-1 flex-col">
      <div className="sticky top-0 z-10 border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
        <StepChecklist steps={steps} current={finished ? null : step} done={doneSteps} labels={labels} />
      </div>

      <div className="flex-1 space-y-3 px-4 py-4" aria-live="polite">
        {banner}
        {items.map((item) => {
          switch (item.kind) {
            case "tutor":
              return (
                <div key={item.id} className="me-6" data-testid={`${testIdPrefix}-tutor-message`}>
                  {item.text ? (
                    <div dir="auto" className="rounded-3xl bg-muted/60 px-4 py-2.5 text-sm leading-relaxed">
                      <TinyMarkdown source={item.text} />
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 rounded-3xl bg-muted/60 px-4 py-2.5 text-sm text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      المعلّم يكتب…
                    </div>
                  )}
                </div>
              );
            case "learner":
              return (
                <div key={item.id} dir="auto" className="ms-6 rounded-3xl bg-primary/10 px-4 py-2.5 text-sm text-foreground">
                  {item.text}
                </div>
              );
            case "quiz":
              return (
                <DebriefQuizCard
                  key={item.id}
                  items={quiz}
                  outcomes={item.outcomes}
                  onAnswer={onAnswer}
                  onComplete={(outcomes) => finishQuiz(item.id, outcomes)}
                />
              );
            case "shadow":
              return (
                <div key={item.id}>
                  {renderShadow(item.lineIndex, item.outcome, (outcome) => finishShadow(item.id, outcome))}
                </div>
              );
          }
        })}

        {failedStep && !busy && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>لم يردّ المعلّم.</span>
            <Button variant="outline" size="sm" onClick={() => void runTutor(failedStep)}>
              <RotateCcw className="me-1.5 h-3.5 w-3.5" />
              أعد المحاولة
            </Button>
          </div>
        )}

        {finished && renderSummary(items)}
        <div ref={threadEndRef} />
      </div>

      {!finished && (
        <div className="sticky bottom-0 border-t border-border bg-background px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {step ? `${labels[step]} · الخطوة ${steps.indexOf(step) + 1} من ${steps.length}` : ""}
            </span>
            <Button
              size="sm"
              variant={stepComplete ? "default" : "ghost"}
              className={cn(!stepComplete && "text-muted-foreground")}
              onClick={advance}
              disabled={busy || !step || cardOpen}
            >
              {following ? (stepComplete ? `تابع: ${labels[following]}` : "انتقل إلى الخطوة التالية") : "أنهِ الجلسة"}
              <ArrowLeft className="ms-1 h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              send(input);
            }}
          >
            <Textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send(input);
                }
              }}
              placeholder={cardOpen ? "أكمل البطاقة أعلاه أولاً" : "اكتب إجابتك أو قلها…"}
              disabled={cardOpen}
              dir="auto"
              rows={1}
              className="min-h-[40px] resize-none"
              aria-label="إجابتك"
            />
            <Button
              type="button"
              size="icon"
              variant={voice.recording ? "destructive" : "outline"}
              onClick={voice.recording ? voice.stop : voice.start}
              disabled={cardOpen || voice.transcribing}
              aria-label={voice.recording ? "أوقف التسجيل" : "أجب بصوتك"}
            >
              {voice.transcribing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : voice.recording ? (
                <Square className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </Button>
            <Button type="submit" size="icon" disabled={busy || cardOpen || !input.trim()} aria-label="أرسل">
              <Send className="h-4 w-4 rtl:-scale-x-100" />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
