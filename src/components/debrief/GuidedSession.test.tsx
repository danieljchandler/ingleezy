import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuidedSession } from "./GuidedSession";
import { SseChatError } from "@/lib/sseChat";
import type { QuizItem, SessionItem, WireMessage } from "@/lib/videoDebrief";

/**
 * The guided session engine both tutor sessions run on: steps, the tutor's
 * "step done" marker, the quiz and shadowing cards inside the thread, and
 * what the tutor is told about them.
 *
 * The stream is mocked at `streamChat` so these run without a network; the
 * wire format itself is covered by sseChat's own tests.
 */

type Turn = { functionName: string; body: { step: string; messages: WireMessage[] } };

const turns: Turn[] = [];
let replies: Array<string | Error> = [];

vi.mock("@/lib/sseChat", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sseChat")>();
  return {
    ...actual,
    streamChat: vi.fn(async (args: { functionName: string; body: Turn["body"]; onDelta: (d: string, acc: string) => void }) => {
      turns.push({ functionName: args.functionName, body: args.body });
      const reply = replies.shift() ?? "OK";
      if (reply instanceof Error) throw reply;
      args.onDelta(reply, reply);
      return reply;
    }),
  };
});

const toastError = vi.fn();
const capToast = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("@/lib/handleCapResponse", () => ({ showCapToast: (...a: unknown[]) => capToast(...a) }));
vi.mock("@/hooks/useVoiceAnswer", () => ({
  useVoiceAnswer: (onText: (t: string) => void) => ({
    recording: false,
    transcribing: false,
    start: () => onText("spoken words"),
    stop: vi.fn(),
  }),
}));

type Step = "gist" | "words" | "shadow" | "recap";
const STEPS: Step[] = ["gist", "words", "shadow", "recap"];
const LABELS: Record<Step, string> = { gist: "الفكرة", words: "الكلمات", shadow: "قلها", recap: "الخلاصة" };

const QUIZ: QuizItem[] = [
  { id: "q1", english: "tired", arabic: "تعبان", source: "saved", options: ["تعبان", "جوعان"], answerIndex: 0, vocabularyId: "v1" },
];

function renderSession(over: Partial<Parameters<typeof GuidedSession<Step>>[0]> = {}) {
  const onFinish = vi.fn();
  const onAnswer = vi.fn();
  const utils = render(
    <GuidedSession<Step>
      functionName="video-debrief"
      chatBody={(step, messages) => ({ step, messages })}
      steps={STEPS}
      labels={LABELS}
      quiz={QUIZ}
      shadowCount={1}
      onAnswer={onAnswer}
      renderShadow={(lineIndex, outcome, onDone) =>
        outcome ? (
          <p>said line {lineIndex}</p>
        ) : (
          <button onClick={() => onDone({ lineNumber: 4, english: "See you", score: 77 })}>say line {lineIndex}</button>
        )
      }
      renderSummary={(items: SessionItem<Step>[]) => <p data-testid="summary">{items.length} items</p>}
      onFinish={onFinish}
      paywall={<p>paywall</p>}
      testIdPrefix="debrief"
      {...over}
    />,
  );
  return { ...utils, onFinish, onAnswer };
}

const composer = () => screen.getByLabelText("إجابتك");
const lastTurn = () => turns.at(-1)!;

beforeEach(() => {
  turns.length = 0;
  replies = [];
  toastError.mockReset();
  capToast.mockReset();
});
afterEach(() => vi.clearAllMocks());

describe("GuidedSession", () => {
  it("opens on the first step with nothing yet said", async () => {
    replies = ["What was the clip about?"];
    renderSession();

    expect(await screen.findByText("What was the clip about?")).toBeInTheDocument();
    expect(turns).toHaveLength(1);
    expect(turns[0]).toEqual({ functionName: "video-debrief", body: { step: "gist", messages: [] } });
    expect(screen.getByRole("list", { name: "خطوات الجلسة" }).querySelector('[aria-current="step"]')).toHaveTextContent("الفكرة");
    expect(screen.getByRole("button", { name: /انتقل إلى الخطوة التالية/ })).toBeInTheDocument();
  });

  it("sends the learner's answer with the thread so far, and offers Continue once the tutor marks the step done", async () => {
    replies = ["What happened?", "Nice. [[STEP_DONE]]"];
    renderSession();
    await screen.findByText("What happened?");

    fireEvent.change(composer(), { target: { value: "  They met at a café " } });
    fireEvent.keyDown(composer(), { key: "Enter" });

    expect(await screen.findByText("Nice.")).toBeInTheDocument();
    expect(screen.queryByText(/STEP_DONE/)).not.toBeInTheDocument();
    expect(lastTurn().body.messages).toEqual([
      { role: "assistant", content: "What happened?" },
      { role: "user", content: "They met at a café" },
    ]);
    expect(screen.getByRole("button", { name: /تابع: الكلمات/ })).toBeInTheDocument();
  });

  it("ignores an empty answer and puts a spoken answer in the composer, not the thread", async () => {
    renderSession();
    await waitFor(() => expect(turns).toHaveLength(1));

    fireEvent.submit(composer().closest("form")!);
    expect(turns).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "أجب بصوتك" }));
    expect(composer()).toHaveValue("spoken words");
    fireEvent.click(screen.getByRole("button", { name: "أجب بصوتك" }));
    expect(composer()).toHaveValue("spoken words spoken words");
    expect(turns).toHaveLength(1);
  });

  it("puts the quiz in the words step, holds the composer until it is done, and tells the tutor the result", async () => {
    const { onAnswer } = renderSession();
    await waitFor(() => expect(turns).toHaveLength(1));

    // Even if the tutor says the step is done, the quiz comes first.
    replies = ["Let's check your words. [[STEP_DONE]]"];
    fireEvent.click(screen.getByRole("button", { name: /انتقل إلى الخطوة التالية/ }));
    expect(await screen.findByTestId("debrief-quiz-card")).toBeInTheDocument();
    expect(composer()).toBeDisabled();
    // No moving on past an open card: it would hold the composer shut on
    // every later step and report its result under the wrong one.
    expect(screen.getByRole("button", { name: /انتقل إلى الخطوة التالية/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "جوعان" }));
    expect(onAnswer).toHaveBeenCalledWith(QUIZ[0], false);
    replies = ["You mixed up tired and hungry. [[STEP_DONE]]"];
    fireEvent.click(screen.getByRole("button", { name: "أنهِ الاختبار" }));

    expect(await screen.findByTestId("debrief-quiz-summary")).toBeInTheDocument();
    await screen.findByText("You mixed up tired and hungry.");
    expect(composer()).not.toBeDisabled();
    expect(lastTurn().body.step).toBe("words");
    expect(lastTurn().body.messages.at(-1)?.content).toContain("tired");
    expect(screen.getByRole("button", { name: /تابع: قلها/ })).toBeInTheDocument();
  });

  it("deals the shadowing line, reports it, and finishes the session after the last step", async () => {
    const { onFinish } = renderSession({ steps: ["shadow", "recap"] });
    expect(await screen.findByRole("button", { name: "say line 0" })).toBeInTheDocument();

    replies = ["Good rhythm."];
    fireEvent.click(screen.getByRole("button", { name: "say line 0" }));
    await screen.findByText("Good rhythm.");
    expect(screen.getByText("said line 0")).toBeInTheDocument();
    expect(lastTurn().body.messages.at(-1)?.content).toContain("77/100");

    replies = ["That's a wrap."];
    fireEvent.click(screen.getByRole("button", { name: /الخطوة التالية|تابع/ }));
    await screen.findByText("That's a wrap.");
    fireEvent.click(screen.getByRole("button", { name: /أنهِ الجلسة/ }));

    expect(screen.getByTestId("summary")).toBeInTheDocument();
    expect(screen.queryByLabelText("إجابتك")).not.toBeInTheDocument();
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect([...onFinish.mock.calls[0][1]]).toEqual(["shadow", "recap"]);
  });

  it("shows the paywall when the server refuses the session", async () => {
    replies = [new SseChatError(403, { error: "subscription_required" })];
    renderSession();
    expect(await screen.findByText("paywall")).toBeInTheDocument();
  });

  it.each([
    ["a capped learner", new SseChatError(429, { message: "limit", limit: 5 }), () => expect(capToast).toHaveBeenCalled()],
    ["a busy tutor", new SseChatError(429, null), () => expect(toastError).toHaveBeenCalledWith("المعلّم مشغول. حاول بعد لحظة.")],
    ["no credit", new SseChatError(402, null), () => expect(toastError).toHaveBeenCalledWith("نفد رصيد الذكاء الاصطناعي")],
    ["a broken stream", new Error("network"), () => expect(toastError).not.toHaveBeenCalled()],
  ])("offers a retry after %s", async (_why, failure, check) => {
    replies = [failure, "Back again."];
    renderSession();

    const retry = await screen.findByRole("button", { name: /أعد المحاولة/ });
    check();
    expect(screen.queryAllByTestId("debrief-tutor-message")).toHaveLength(0);

    await act(async () => fireEvent.click(retry));
    expect(await screen.findByText("Back again.")).toBeInTheDocument();
    expect(lastTurn().body.step).toBe("gist");
  });

  it("shows the banner and starts nothing without steps", () => {
    renderSession({ steps: [], banner: <p>already done</p> });
    expect(screen.getByText("already done")).toBeInTheDocument();
    expect(turns).toHaveLength(0);
  });
});
