import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiAssistantProvider, useAiAssistant } from "@/contexts/AiAssistantContext";
import { renderWithProviders } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { streaming, type FunctionResponse } from "@/test/support/server/functions";
import { ChatTab } from "./ChatTab";

/**
 * One conversation with the tutor: what a reply can carry besides words, what
 * happens when there is no reply, and what is kept.
 *
 * `useAssistantChat` holds the logic and is exercised here through the screen,
 * since the thread is where every one of its decisions shows.
 */

const FLOW = { timeout: 5000 };

let cleanup: (() => void) | undefined;
let assistant: ReturnType<typeof useAiAssistant>;
let place: ReturnType<typeof useLocation>;

beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

function Probe() {
  assistant = useAiAssistant();
  place = useLocation();
  return null;
}

type Tutor = (body: Record<string, unknown>) => FunctionResponse;

function open(reply: FunctionResponse | Tutor = streaming("Sure."), seed?: (backend: SupabaseBackend) => void) {
  const harness = renderWithProviders(
    <AiAssistantProvider>
      <Probe />
      <ChatTab />
    </AiAssistantProvider>,
    {
      persona: "free",
      route: "/reading",
      seed: (backend) => {
        backend.stubFunction("assistant-chat", ({ body }: { body: unknown }) =>
          typeof reply === "function" ? reply(body as Record<string, unknown>) : reply,
        );
        for (const table of ["saved_chat_conversations", "user_vocabulary", "user_phrases"]) backend.db.seed(table, []);
        seed?.(backend);
      },
    },
  );
  cleanup = harness.cleanup;
  return harness;
}

const box = () => screen.findByRole("textbox");
async function say(text: string) {
  fireEvent.change(await box(), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "أرسل" }));
}
const shows = (text: string) => waitFor(() => expect(document.body).toHaveTextContent(text), FLOW);
const sent = (backend: SupabaseBackend) => backend.callsTo("assistant-chat").map((c) => c.body as Record<string, unknown>);

const withActions = (actions: unknown[], text = "Here you go."): FunctionResponse => ({
  status: 200,
  body: null,
  stream: [{ ingleezy: { type: "actions", actions } }, { choices: [{ delta: { content: text } }] }],
});

describe("action cards", () => {
  it("does nothing until the card is tapped, then saves with the learner's own session", async () => {
    const { backend } = open(withActions([{ type: "save_word", english: "exhausted", arabic: "منهك" }]));
    await say("احفظ exhausted");

    const save = await screen.findByRole("button", { name: "احفظ: exhausted" }, FLOW);
    expect(backend.db.rows("user_vocabulary")).toHaveLength(0);

    fireEvent.click(save);
    await waitFor(() => expect(backend.db.rows("user_vocabulary")).toHaveLength(1), FLOW);
    expect(backend.db.rows("user_vocabulary")[0]).toMatchObject({
      word_english: "exhausted",
      word_arabic: "منهك",
      source: "ask-ai",
    });
    expect(await screen.findByRole("button", { name: "محفوظة: exhausted" })).toBeDisabled();
  });

  it("puts a phrase in the phrase deck, and says when saving failed", async () => {
    const { backend } = open(withActions([{ type: "save_word", english: "long time no see", arabic: "من زمان" }]));
    await say("احفظها");
    const save = await screen.findByRole("button", { name: "احفظ: long time no see" }, FLOW);

    backend.db.failWrites("user_phrases", 500);
    fireEvent.click(save);
    expect(await screen.findByText("تعذّر الحفظ. حاول مرة أخرى.")).toBeInTheDocument();

    backend.db.clearFailure("user_phrases");
    fireEvent.click(save);
    await waitFor(() => expect(backend.db.rows("user_phrases")).toHaveLength(1), FLOW);
  });

  it("opens a page of the app with the question, and refuses any other address", async () => {
    open(
      withActions([
        { type: "open_tool", to: "https://evil.example" },
        { type: "open_tool", to: "/how-do-i-say", query: "تعبان" },
      ]),
    );
    await say("كيف أقول تعبان؟");

    const list = await screen.findByRole("list", { name: "ما يمكنك فعله الآن" }, FLOW);
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(within(list).getByRole("button", { name: "افتح: كيف أقول؟" }));

    expect(place.pathname).toBe("/how-do-i-say");
    expect(place.state).toEqual({ askQuery: "تعبان" });
  });

  it("is an ordinary chat when the frame is not one it knows", async () => {
    open({
      status: 200,
      body: null,
      stream: [{ ingleezy: { type: "actions", actions: "rm -rf" } }, { choices: [{ delta: { content: "Sure." } }] }],
    });
    await say("hello");

    await shows("Sure.");
    expect(screen.queryByRole("list", { name: "ما يمكنك فعله الآن" })).not.toBeInTheDocument();
  });
});

describe("a question with no answer", () => {
  it("says so in the thread and asks again in its place, not as a second copy", async () => {
    const { backend } = open();
    backend.stubFunctionFailure("assistant-chat");
    await say("ما معنى wander؟");

    const retry = await screen.findByRole("button", { name: "أعد المحاولة" }, FLOW);
    backend.stubFunction("assistant-chat", streaming("To walk slowly."));
    fireEvent.click(retry);

    await shows("To walk slowly.");
    expect(sent(backend).at(-1)?.messages).toEqual([{ role: "user", content: "ما معنى wander؟" }]);
    expect(screen.queryByRole("button", { name: "أعد المحاولة" })).not.toBeInTheDocument();
  });

  it("offers the plan once the day's allowance is used", async () => {
    const { backend } = open();
    backend.stubFunctionCapped("assistant-chat");
    await say("hello");

    expect(await screen.findByRole("link", { name: "رقِّ اشتراكك" }, FLOW)).toHaveAttribute("href", "/pricing");
    expect(screen.queryByRole("button", { name: "أعد المحاولة" })).not.toBeInTheDocument();
  });

  it("stops on the learner's word", async () => {
    open();
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) =>
      String(input instanceof Request ? input.url : input).includes("/assistant-chat")
        ? new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")));
          })
        : realFetch(input, init),
    );
    await say("tell me a long story");
    expect(await screen.findByRole("status", { name: "المعلّم يفكّر" })).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "أوقف الرد" }));

    expect(await screen.findByText("أوقفتَ الرد.")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "المعلّم يفكّر" })).not.toBeInTheDocument();
  });
});

describe("history", () => {
  it("keeps a chat as one row that grows, and starts another after New chat", async () => {
    const { backend } = open();
    const rows = () => backend.db.rows("saved_chat_conversations");
    await say("first");
    await waitFor(() => expect(rows()).toHaveLength(1), FLOW);
    await waitFor(() => expect(assistant.conversationId).toBeTruthy());
    await say("second");
    await waitFor(() => expect(rows()[0].messages).toHaveLength(4), FLOW);
    expect(rows()).toHaveLength(1);

    act(() => assistant.newChat());
    await say("third");
    await waitFor(() => expect(rows()).toHaveLength(2), FLOW);
    expect(rows().map((r) => (r.messages as unknown[]).length).sort()).toEqual([2, 4]);
  });

  it("does not keep a question that was never answered", async () => {
    const { backend } = open();
    backend.stubFunctionFailure("assistant-chat");
    await say("hello");
    await screen.findByRole("button", { name: "أعد المحاولة" }, FLOW);

    expect(backend.db.rows("saved_chat_conversations")).toHaveLength(0);
  });
});

describe("a role-play", () => {
  const DEBRIEF = {
    goal: "reached",
    wentWell: ["طلبت بأدب."],
    corrections: [{ said: "I want tea", better: "I'd like a tea, please.", note: "ألطف." }],
    words: [{ english: "receipt", arabic: "إيصال" }],
  };

  /** The tutor's side: it opens, then ends the scene once the learner has ordered. */
  const tutor: Tutor = (body) => {
    const roleplay = body.roleplay as { phase: string } | undefined;
    if (roleplay?.phase === "debrief") return { status: 200, body: { debrief: DEBRIEF } };
    return (body.messages as unknown[]).length === 1
      ? streaming("Hi! What can I get you?")
      : streaming("[[CORRECTION]] قل I'd like\n", "Here is your receipt.\n[[GOAL_MET]]");
  };

  async function startScene() {
    fireEvent.click(await screen.findByRole("button", { name: "مثّل معي موقفاً" }));
    fireEvent.click(await screen.findByRole("button", { name: /في المقهى/ }));
    await shows("What can I get you?");
  }

  it("runs in English to its goal, then assesses what was said", async () => {
    const { backend } = open(tutor);
    await startScene();
    expect(screen.getByRole("region", { name: "مشهد: في المقهى" })).toBeInTheDocument();
    expect(sent(backend)[0]).toMatchObject({ roleplay: { phase: "turn", scene: { role: "the barista" } } });

    await say("I want tea");

    const card = await screen.findByRole("region", { name: "تقييم المشهد: في المقهى" }, FLOW);
    await waitFor(() => expect(card).toHaveTextContent("وصلت إلى هدفك."), FLOW);
    expect(card).toHaveTextContent("I'd like a tea, please.");
    expect(within(card).getByRole("button", { name: "احفظ: receipt" })).toBeEnabled();
    // Its markers are the app's, not the learner's to read.
    expect(document.body).not.toHaveTextContent("GOAL_MET");
    expect(document.body).not.toHaveTextContent("CORRECTION");
    expect(screen.queryByRole("region", { name: "مشهد: في المقهى" })).not.toBeInTheDocument();

    // The next question is an ordinary one again.
    await say("شكراً");
    await waitFor(() => expect(sent(backend).at(-1)).not.toHaveProperty("roleplay"), FLOW);
  });

  it("does not pay for an assessment of a scene nobody spoke in", async () => {
    const { backend } = open(tutor);
    await startScene();
    fireEvent.click(await screen.findByRole("button", { name: "أنهِ المشهد" }));

    expect(await screen.findByText(/انتهى المشهد قبل أن تتكلم/)).toBeInTheDocument();
    expect(sent(backend)).toHaveLength(1);
  });

  it("offers another try when the assessment is not one", async () => {
    let good = false;
    open((body) => {
      if ((body.roleplay as { phase: string } | undefined)?.phase !== "debrief") return tutor(body);
      return { status: 200, body: { debrief: good ? DEBRIEF : { goal: "A+" } } };
    });
    await startScene();
    await say("I want tea");

    expect(await screen.findByText("تعذّر تقييم المشهد.", undefined, FLOW)).toBeInTheDocument();
    good = true;
    fireEvent.click(screen.getByRole("button", { name: "أعد المحاولة" }));
    await shows("وصلت إلى هدفك.");
  });
});
