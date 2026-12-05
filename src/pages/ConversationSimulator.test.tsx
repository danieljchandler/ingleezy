import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast as sonnerToast } from "sonner";
import { renderWithProviders } from "@/test/support/react/harness";
import { FREECHAT_KEY_PREFIX } from "@/lib/storageKeys";
import { supabase } from "@/integrations/supabase/client";
import ConversationSimulator from "./ConversationSimulator";

/**
 * Push-to-talk transcription in the Conversation Simulator.
 *
 * The learner speaks English to an AI conversation partner, so recorded audio
 * must go to the English ASR endpoint (`deepgram-transcribe`) as multipart
 * `FormData` (`audio` as `recording.webm` + `language="en"`), never to the
 * Arabic-only `munsit-transcribe` endpoint.
 */

const streamChatMock = vi.hoisted(() =>
  vi.fn(async ({ onDelta }: { onDelta: (delta: string, accumulated: string) => void }) => {
    const reply = "Hi! What would you like to talk about?";
    onDelta(reply, reply);
    return reply;
  }),
);

vi.mock("@/lib/sseChat", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sseChat")>();
  return {
    ...actual,
    streamChat: streamChatMock,
  };
});

vi.mock("@/hooks/useLiveVoice", () => ({
  ENGINE_NAME: { gemini: "Gemini Live", realtime: "ChatGPT Realtime" },
  defaultVoiceEngine: () => "gemini",
  useLiveVoice: () => ({
    status: "idle",
    error: null,
    turns: [],
    muted: false,
    setMuted: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    engine: "gemini",
  }),
}));

interface FakeRecorder {
  state: string;
  options?: MediaRecorderOptions;
  start: ReturnType<typeof vi.fn>;
  stop: () => void;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
}

let recorders: FakeRecorder[] = [];
let recordedBytes = 32;
const micTracks: Array<{ stop: ReturnType<typeof vi.fn> }> = [];

const originals = {
  MediaRecorder: (globalThis as Record<string, unknown>).MediaRecorder,
  mediaDevices: Object.getOwnPropertyDescriptor(navigator, "mediaDevices"),
};

class FakeMediaRecorder {
  static isTypeSupported = () => true;
  state = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start = vi.fn(() => {
    this.state = "recording";
  });

  constructor(_stream: MediaStream, public options?: MediaRecorderOptions) {
    recorders.push(this as unknown as FakeRecorder);
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({
      data: new Blob([new Uint8Array(recordedBytes)], { type: "audio/webm" }),
    });
    this.onstop?.();
  }
}

type InvokeFn = typeof supabase.functions.invoke;
type InvokeResult = Awaited<ReturnType<InvokeFn>>;

/**
 * Intercept `deepgram-transcribe` at `FunctionsClient.prototype.invoke` so the
 * test inspects the real `FormData` without pushing a jsdom `Blob` through
 * undici's `new Request({ body: formData }).formData()` (which stalls in CI).
 */
function spyFunctionsInvoke(handler: () => Promise<InvokeResult> | InvokeResult) {
  const functionsProto = Object.getPrototypeOf(supabase.functions) as typeof supabase.functions;
  const originalInvoke = functionsProto.invoke;
  return vi.spyOn(functionsProto, "invoke").mockImplementation(function (
    this: typeof supabase.functions,
    fnName: string,
    options?: Parameters<InvokeFn>[1],
  ) {
    if (fnName === "deepgram-transcribe") {
      return Promise.resolve(handler());
    }
    return originalInvoke.call(this, fnName, options);
  });
}

let cleanup: (() => void) | undefined;

beforeEach(() => {
  recorders = [];
  micTracks.length = 0;
  recordedBytes = 32;
  streamChatMock.mockClear();
  expect(FREECHAT_KEY_PREFIX).toBe("ingleezy_freechat_v1");

  (globalThis as Record<string, unknown>).MediaRecorder = FakeMediaRecorder;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        const track = { stop: vi.fn() };
        micTracks.push(track);
        return { getTracks: () => [track] } as unknown as MediaStream;
      }),
    },
  });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
  (globalThis as Record<string, unknown>).MediaRecorder = originals.MediaRecorder;
  if (originals.mediaDevices) {
    Object.defineProperty(navigator, "mediaDevices", originals.mediaDevices);
  }
});

async function renderPushToTalkChat() {
  const harness = renderWithProviders(<ConversationSimulator />, {
    persona: "free",
  });
  cleanup = harness.cleanup;

  // Exit the default live voice panel to reach the typed / push-to-talk thread.
  fireEvent.click(screen.getByRole("button", { name: "إنهاء المكالمة" }));
  fireEvent.click(await screen.findByRole("button", { name: "حديث حر" }));

  // Wait for the opening tutor reply to finish streaming so the mic button is enabled.
  const micButton = await screen.findByRole("button", { name: "اضغط مطولاً وتحدّث" });
  await waitFor(() => expect(micButton).toBeEnabled());

  return { ...harness, micButton };
}

async function recordPushToTalk(micButton: HTMLElement) {
  fireEvent.pointerDown(micButton);
  await screen.findByText("أستمع إليك… اترك الزر عندما تنتهي");

  await act(async () => {
    fireEvent.pointerUp(micButton);
  });
}

describe("ConversationSimulator push-to-talk transcription", () => {
  it("invokes deepgram-transcribe with FormData (language='en', audio file) and never munsit-transcribe", async () => {
    const invokeSpy = spyFunctionsInvoke(() => ({
      data: { text: "I would like a coffee", words: [] },
      error: null,
    }));
    const { backend, micButton } = await renderPushToTalkChat();

    await recordPushToTalk(micButton);

    await waitFor(() =>
      expect(
        invokeSpy.mock.calls.filter(([fnName]) => fnName === "deepgram-transcribe"),
      ).toHaveLength(1),
    );

    // Must never route English learner speech to the Arabic-only Munsit ASR.
    expect(backend.callsTo("munsit-transcribe")).toHaveLength(0);
    expect(
      invokeSpy.mock.calls.filter(([fnName]) => fnName === "munsit-transcribe"),
    ).toHaveLength(0);

    const deepgramInvokeCall = invokeSpy.mock.calls.find(
      ([fnName]) => fnName === "deepgram-transcribe",
    );
    expect(deepgramInvokeCall).toBeDefined();
    const invokeBody = (deepgramInvokeCall?.[1] as { body?: unknown } | undefined)?.body;
    expect(invokeBody).toBeInstanceOf(FormData);

    const formData = invokeBody as FormData;
    expect(formData.get("language")).toBe("en");
    const audioEntry = formData.get("audio");
    expect(audioEntry).toBeInstanceOf(File);
    expect((audioEntry as File).name).toBe("recording.webm");
    expect((audioEntry as File).type).toBe("audio/webm");
    expect((audioEntry as File).size).toBe(recordedBytes);

    // The transcribed English text is appended as a user message and sent to free-chat.
    expect(await screen.findByText("I would like a coffee")).toBeInTheDocument();
    expect(streamChatMock).toHaveBeenCalledTimes(2);
    expect(streamChatMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        functionName: "free-chat",
        body: expect.objectContaining({
          messages: expect.arrayContaining([
            expect.objectContaining({ role: "user", content: "I would like a coffee" }),
          ]),
        }),
      }),
    );
    await waitFor(() => expect(micButton).toBeEnabled());
    expect(micTracks.every((track) => track.stop.mock.calls.length === 1)).toBe(true);
  });

  it("handles daily cap 429 responses via showCapToastIfLimited and resets transcribing state", async () => {
    const toastErrorSpy = vi.spyOn(sonnerToast, "error");
    spyFunctionsInvoke(() => ({
      data: null,
      error: {
        message: "Edge Function returned a non-2xx status code",
        context: new Response(
          JSON.stringify({
            error: "daily_limit_reached",
            message: "You've hit today's free limit.",
            limit: 30,
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        ),
      },
    }));
    const { micButton } = await renderPushToTalkChat();

    await recordPushToTalk(micButton);

    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalled());
    expect(toastErrorSpy).toHaveBeenCalledWith(
      "بلغت حدّك المجاني اليوم",
      expect.any(Object),
    );
    expect(streamChatMock).toHaveBeenCalledTimes(1); // Only the initial opener
    await waitFor(() => expect(micButton).toBeEnabled());
  });

  it("shows a destructive toast on transcription errors and resets transcribing state", async () => {
    const toastErrorSpy = vi.spyOn(sonnerToast, "error");
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    spyFunctionsInvoke(() => ({
      data: null,
      error: new Error("asr unavailable"),
    }));
    const { micButton } = await renderPushToTalkChat();

    await recordPushToTalk(micButton);

    await waitFor(() =>
      expect(toastErrorSpy).toHaveBeenCalledWith("تعذّر التفريغ", {
        description: "asr unavailable",
        duration: undefined,
      }),
    );
    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(streamChatMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(micButton).toBeEnabled());
  });

  it("shows an empty-speech toast when deepgram-transcribe returns blank text", async () => {
    const toastErrorSpy = vi.spyOn(sonnerToast, "error");
    spyFunctionsInvoke(() => ({
      data: { text: "   ", words: [] },
      error: null,
    }));
    const { micButton } = await renderPushToTalkChat();

    await recordPushToTalk(micButton);

    await waitFor(() =>
      expect(toastErrorSpy).toHaveBeenCalledWith("لم نسمع ذلك", {
        description: "أعد التسجيل.",
        duration: undefined,
      }),
    );
    expect(streamChatMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(micButton).toBeEnabled());
  });
});
