import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVoiceAnswer } from "./useVoiceAnswer";

/**
 * Answering the tutor by voice: the take goes to the English recogniser and
 * the text comes back to the composer, never straight to the tutor.
 */

const invokeMock = vi.fn();
const toastError = vi.fn();
const capToast = vi.fn((..._args: unknown[]) => false);

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invokeMock(...args) } },
}));
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));
vi.mock("@/lib/handleCapResponse", () => ({ showCapToastIfLimited: (...args: unknown[]) => capToast(...args) }));

let emptyTake = false;
const stopTrack = vi.fn();

class MockMediaRecorder {
  state: "inactive" | "recording" = "inactive";
  mimeType = "";
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(emptyTake ? [] : ["audio"]) });
    this.onstop?.();
  }
}

beforeEach(() => {
  emptyTake = false;
  stopTrack.mockClear();
  invokeMock.mockReset();
  invokeMock.mockResolvedValue({ data: { text: " I was tired " }, error: null });
  toastError.mockReset();
  capToast.mockReset();
  capToast.mockReturnValue(false);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) },
  });
  vi.stubGlobal("MediaRecorder", MockMediaRecorder);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function recordOnce(onText = vi.fn(), language?: "en" | "ar") {
  const hook = renderHook(() => useVoiceAnswer(onText, language));
  await act(() => hook.result.current.start());
  expect(hook.result.current.recording).toBe(true);
  act(() => hook.result.current.stop());
  await waitFor(() => expect(hook.result.current.transcribing).toBe(false));
  return { hook, onText };
}

describe("useVoiceAnswer", () => {
  it("transcribes the take as English and hands the text to the composer", async () => {
    const { hook, onText } = await recordOnce();
    await waitFor(() => expect(onText).toHaveBeenCalledWith("I was tired"));

    const [name, options] = invokeMock.mock.calls[0] as [string, { body: FormData }];
    expect(name).toBe("deepgram-transcribe");
    expect(options.body.get("language")).toBe("en");
    expect(options.body.get("audio")).toBeInstanceOf(Blob);
    expect(stopTrack).toHaveBeenCalled();
    expect(hook.result.current.recording).toBe(false);
  });

  it("listens for Arabic when a question may be asked in it", async () => {
    await recordOnce(vi.fn(), "ar");
    await waitFor(() => expect(invokeMock).toHaveBeenCalled());

    const [, options] = invokeMock.mock.calls[0] as [string, { body: FormData }];
    expect(options.body.get("language")).toBe("ar");
  });

  it("says so when the microphone is refused", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => Promise.reject(new Error("denied"))) },
    });
    const hook = renderHook(() => useVoiceAnswer(vi.fn()));
    await act(() => hook.result.current.start());
    expect(toastError).toHaveBeenCalledWith("الميكروفون محجوب", expect.anything());
    expect(hook.result.current.recording).toBe(false);
  });

  it("sends nothing for an empty take", async () => {
    emptyTake = true;
    await recordOnce();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it.each([
    ["no text came back", { data: { text: "  " }, error: null }],
    ["the function failed", { data: null, error: new Error("boom") }],
  ])("asks to try again when %s", async (_why, response) => {
    invokeMock.mockResolvedValue(response);
    const { onText } = await recordOnce();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("لم نسمع ذلك", expect.anything()));
    expect(onText).not.toHaveBeenCalled();
  });

  it("asks to try again when the request throws", async () => {
    invokeMock.mockRejectedValue(new Error("offline"));
    await recordOnce();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("لم نسمع ذلك", expect.anything()));
  });

  it("leaves the cap to its own toast", async () => {
    capToast.mockReturnValue(true);
    const { onText } = await recordOnce();
    expect(onText).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("lets go of the microphone when this browser cannot record", async () => {
    vi.stubGlobal(
      "MediaRecorder",
      class {
        constructor() {
          throw new Error("NotSupportedError");
        }
      },
    );
    const hook = renderHook(() => useVoiceAnswer(vi.fn()));
    await act(() => hook.result.current.start());
    expect(stopTrack).toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("لا يمكن التسجيل في هذا المتصفح", expect.anything());
    expect(hook.result.current.recording).toBe(false);
  });

  it("ignores a second start while recording, and a stop when idle", async () => {
    const hook = renderHook(() => useVoiceAnswer(vi.fn()));
    act(() => hook.result.current.stop());
    await act(() => hook.result.current.start());
    await act(() => hook.result.current.start());
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
    hook.unmount();
  });
});
