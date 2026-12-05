import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAPTURE_PROCESSOR_NAME,
  CAPTURE_WORKLET_URL,
  createPcmPlayer,
  startMicCapture,
  supportsAudioWorklet,
} from "@/lib/geminiLiveAudio";
import { AUDIO_CHUNK_SAMPLES } from "@/lib/geminiLiveProtocol";
import { FakeAudioContext, FakeWorkletNode, fakeMediaDevices } from "@/test/support/geminiLiveFakes";

const ctxOf = () => new FakeAudioContext() as unknown as AudioContext;

beforeEach(() => {
  vi.stubGlobal("AudioWorkletNode", FakeWorkletNode);
  FakeWorkletNode.last = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("microphone capture", () => {
  it("loads the worklet from the site's own origin and opens the mic with echo cancellation", async () => {
    const ctx = new FakeAudioContext();
    const media = fakeMediaDevices();
    await startMicCapture(ctx as unknown as AudioContext, () => {}, media);

    expect(ctx.addedModules).toEqual([CAPTURE_WORKLET_URL]);
    expect(CAPTURE_WORKLET_URL.startsWith("/")).toBe(true);
    expect(FakeWorkletNode.last?.name).toBe(CAPTURE_PROCESSOR_NAME);
    expect(media.getUserMedia).toHaveBeenCalledWith({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  });

  it("turns 48 kHz worklet frames into 16 kHz chunks of the documented size", async () => {
    const ctx = new FakeAudioContext(); // 48 kHz
    const chunks: Int16Array[] = [];
    await startMicCapture(ctx as unknown as AudioContext, (c) => chunks.push(c), fakeMediaDevices());

    // 0.5 s at 48 kHz in 2048-sample frames, like the worklet batches them.
    const frame = new Float32Array(2048).fill(0.25);
    for (let i = 0; i < 12; i++) FakeWorkletNode.last!.post(frame);

    // 12 * 2048 / 3 = 8192 samples at 16 kHz.
    const total = chunks.reduce((n, c) => n + c.length, 0);
    expect(chunks.length).toBe(Math.floor(8190 / AUDIO_CHUNK_SAMPLES));
    expect(chunks.every((c) => c.length === AUDIO_CHUNK_SAMPLES)).toBe(true);
    expect(total).toBeGreaterThan(8000 - AUDIO_CHUNK_SAMPLES);
    expect(chunks[0][10]).toBe(Math.round(0.25 * 0x7fff));
  });

  it("drops frames while muted and turns the track off", async () => {
    const ctx = new FakeAudioContext();
    const media = fakeMediaDevices();
    const chunks: Int16Array[] = [];
    const capture = await startMicCapture(ctx as unknown as AudioContext, (c) => chunks.push(c), media);

    capture.setMuted(true);
    FakeWorkletNode.last!.post(new Float32Array(48000));
    expect(chunks).toHaveLength(0);
    expect(media.tracks[0].enabled).toBe(false);

    capture.setMuted(false);
    expect(media.tracks[0].enabled).toBe(true);
  });

  it("releases the microphone on stop, and stop is safe twice", async () => {
    const ctx = new FakeAudioContext();
    const media = fakeMediaDevices();
    const chunks: Int16Array[] = [];
    const capture = await startMicCapture(ctx as unknown as AudioContext, (c) => chunks.push(c), media);

    capture.stop();
    capture.stop();
    expect(media.tracks[0].stop).toHaveBeenCalledTimes(1);
    FakeWorkletNode.last!.post(new Float32Array(48000));
    expect(chunks).toHaveLength(0);
  });

  it("passes a refused microphone straight up, and never opens one", async () => {
    const ctx = new FakeAudioContext();
    const media = fakeMediaDevices({ reject: Object.assign(new Error("denied"), { name: "NotAllowedError" }) });
    await expect(startMicCapture(ctx as unknown as AudioContext, () => {}, media)).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(media.tracks).toHaveLength(0);
  });

  it("releases the microphone when the audio graph cannot be built", async () => {
    const ctx = new FakeAudioContext();
    const media = fakeMediaDevices();
    vi.stubGlobal("AudioWorkletNode", class { constructor() { throw new Error("no worklet"); } });
    await expect(startMicCapture(ctx as unknown as AudioContext, () => {}, media)).rejects.toThrow("no worklet");
    expect(media.tracks[0].stop).toHaveBeenCalledTimes(1);
  });
});

describe("worklet support", () => {
  it("needs both the node class and the context's audioWorklet", () => {
    expect(supportsAudioWorklet(new FakeAudioContext())).toBe(true);
    expect(supportsAudioWorklet({})).toBe(false);
    expect(supportsAudioWorklet(null)).toBe(false);
    vi.stubGlobal("AudioWorkletNode", undefined);
    expect(supportsAudioWorklet(new FakeAudioContext())).toBe(false);
  });
});

describe("playback", () => {
  it("plays PCM at the rate it came in, back to back with no gap", () => {
    const ctx = new FakeAudioContext();
    const player = createPcmPlayer(ctx as unknown as AudioContext);
    ctx.currentTime = 2;

    player.enqueue(Int16Array.from([0, 16384, -16384, 0]), 24000);
    player.enqueue(new Int16Array(2400), 24000); // 100 ms
    player.enqueue(new Int16Array(2400), 24000);

    expect(ctx.sources).toHaveLength(3);
    const [a, b, c] = ctx.sources;
    expect(a.buffer?.sampleRate).toBe(24000);
    expect(a.startedAt).toBeCloseTo(2.05);
    expect(b.startedAt).toBeCloseTo(2.05 + 4 / 24000);
    expect(c.startedAt).toBeCloseTo(b.startedAt! + 0.1);
    expect(ctx.channelData[0][1]).toBeCloseTo(16384 / 0x7fff, 3);
  });

  it("flushes everything queued or playing, and restarts from now", () => {
    const ctx = new FakeAudioContext();
    const player = createPcmPlayer(ctx as unknown as AudioContext);
    player.enqueue(new Int16Array(2400), 24000);
    player.enqueue(new Int16Array(2400), 24000);

    player.flush();

    expect(ctx.sources.every((s) => s.stopped)).toBe(true);
    ctx.currentTime = 1;
    player.enqueue(new Int16Array(2400), 24000);
    expect(ctx.sources[2].startedAt).toBeCloseTo(1.05); // not after the flushed audio
  });

  it("exposes the voice as a stream for the orb", () => {
    const player = createPcmPlayer(ctxOf());
    expect(player.stream).toMatchObject({ id: "fake-dest-stream" });
  });

  it("ignores an empty chunk", () => {
    const ctx = new FakeAudioContext();
    createPcmPlayer(ctx as unknown as AudioContext).enqueue(new Int16Array(0), 24000);
    expect(ctx.sources).toHaveLength(0);
  });
});
