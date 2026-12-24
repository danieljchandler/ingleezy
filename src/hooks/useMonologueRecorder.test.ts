import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMonologueRecorder } from "./useMonologueRecorder";

/** jsdom has no microphone, so these stand in for the three browser APIs the hook drives. */
let loud = true;
let bytes = 9000;
let supported = ["audio/webm;codecs=opus"];
let getUserMedia: ReturnType<typeof vi.fn>;
const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] };

class FakeRecorder {
  static isTypeSupported = (t: string) => supported.includes(t);
  state = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_: unknown, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "";
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array(bytes)]) });
    this.onstop?.();
  }
}

class FakeAudioContext {
  createMediaStreamSource = () => ({ connect: () => {} });
  createAnalyser = () => ({
    fftSize: 8,
    getFloatTimeDomainData: (buffer: Float32Array) => buffer.fill(loud ? 0.3 : 0),
  });
  close = () => Promise.resolve();
}

beforeEach(() => {
  loud = true;
  bytes = 9000;
  supported = ["audio/webm;codecs=opus"];
  track.stop.mockClear();
  getUserMedia = vi.fn(async () => stream);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

async function recording(maxDurationMs = 60_000) {
  const onComplete = vi.fn();
  const hook = renderHook(() => useMonologueRecorder());
  await act(() => hook.result.current.start({ maxDurationMs, onComplete }));
  return { ...hook, onComplete };
}

describe("useMonologueRecorder", () => {
  it("hands over the take when the learner stops, and lets the microphone go", async () => {
    const { result, onComplete } = await recording();
    expect(result.current.isRecording).toBe(true);
    await waitFor(() => expect(result.current.level).toBeGreaterThan(0));
    act(() => result.current.stop());
    expect(onComplete).toHaveBeenCalledWith(expect.any(Blob), "manual", expect.any(Number));
    expect(result.current.isRecording).toBe(false);
    expect(track.stop).toHaveBeenCalled();
  });

  it("ends by itself when the time is up", async () => {
    const { onComplete } = await recording(80);
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(expect.any(Blob), "timeout", expect.any(Number)));
  });

  it("hands over nothing when nobody spoke", async () => {
    loud = false;
    const { result, onComplete } = await recording();
    act(() => result.current.stop());
    expect(onComplete).toHaveBeenCalledWith(null, "no-audio", expect.any(Number));
  });

  it("records MP4 where WebM is not supported", async () => {
    supported = ["audio/mp4"];
    const { result, onComplete } = await recording();
    await waitFor(() => expect(result.current.level).toBeGreaterThan(0));
    act(() => result.current.stop());
    expect((onComplete.mock.calls[0][0] as Blob).type).toBe("audio/mp4");
  });

  it("says when the microphone is refused, or missing", async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    const { result } = await recording();
    expect(result.current.failed).toBe("denied");
    getUserMedia.mockRejectedValueOnce(new Error("no device"));
    await act(() => result.current.start({ maxDurationMs: 1000, onComplete: vi.fn() }));
    expect(result.current.failed).toBe("unavailable");
  });

  it("reports nothing after the page is left, even mid-permission", async () => {
    const { unmount, onComplete } = await recording();
    unmount();
    expect(track.stop).toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();

    track.stop.mockClear();
    let allow = (_: unknown) => {};
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => (allow = resolve)));
    const late = renderHook(() => useMonologueRecorder());
    const pending = late.result.current.start({ maxDurationMs: 1000, onComplete });
    late.unmount();
    allow(stream);
    await pending;
    expect(track.stop).toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });
});
