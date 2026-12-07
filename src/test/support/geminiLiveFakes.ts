// Fakes for the Gemini Live client's tests: a socket that records what is sent
// and delivers what a test hands it, a fake audio context, and message helpers.
// Nothing here opens a real connection; the app code under test only ever sees
// these objects.

import { vi } from "vitest";
import { int16ToBase64 } from "@/lib/geminiLiveProtocol";
import type { SocketLike } from "@/lib/geminiLiveSession";

export class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  static get last(): FakeSocket {
    return FakeSocket.all[FakeSocket.all.length - 1];
  }
  static reset() {
    FakeSocket.all = [];
  }

  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  closed: { code?: number; reason?: string } | null = null;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(public url: string) {
    FakeSocket.all.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close(code?: number, reason?: string) {
    this.closed = { code, reason };
    this.readyState = 3;
  }

  // Test drivers.
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }

  deliver(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  /** The server dropping the connection. */
  drop(code = 1006, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  /** Messages of one kind among those sent, e.g. `sentOf("realtimeInput")`. */
  sentOf(key: string) {
    return this.sent.filter((m) => key in m);
  }
}

/** Let queued promise work (frame decoding, tool calls) run. */
export const flush = async () => {
  for (let i = 0; i < 80; i++) await Promise.resolve();
};

export const setupComplete = () => ({ setupComplete: {} });
export const resumptionUpdate = (handle: string, resumable = true) => ({
  sessionResumptionUpdate: { newHandle: handle, resumable },
});
export const interrupted = () => ({ serverContent: { interrupted: true } });
export const turnComplete = () => ({ serverContent: { turnComplete: true } });
export const goAway = (timeLeft = "30s") => ({ goAway: { timeLeft } });
export const outputText = (text: string) => ({ serverContent: { outputTranscription: { text } } });
export const inputText = (text: string) => ({ serverContent: { inputTranscription: { text } } });
export const audioChunk = (samples: number[], mimeType = "audio/pcm;rate=24000") => ({
  serverContent: { modelTurn: { parts: [{ inlineData: { data: int16ToBase64(Int16Array.from(samples)), mimeType } }] } },
});
export const toolCall = (calls: Array<{ id: string; name: string; args?: Record<string, unknown> }>) => ({
  toolCall: { functionCalls: calls.map((c) => ({ args: {}, ...c })) },
});

export function fakePlayer() {
  return { enqueue: vi.fn(), flush: vi.fn(), close: vi.fn(), stream: null as MediaStream | null };
}

export function fakeMic() {
  return { setMuted: vi.fn(), stop: vi.fn() };
}

// AudioContext.

export class FakeAudioParam {
  value = 1;
}

export class FakeBufferSource {
  buffer: { duration: number; length: number; sampleRate: number } | null = null;
  startedAt: number | null = null;
  stopped = false;
  onended: (() => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start(at: number) {
    this.startedAt = at;
  }
  stop() {
    this.stopped = true;
  }
}

export class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  static closed = 0;
  sampleRate = 48000;
  currentTime = 0;
  destination = {};
  sources: FakeBufferSource[] = [];
  channelData: Float32Array[] = [];
  addedModules: string[] = [];
  audioWorklet = { addModule: vi.fn(async (url: string) => { this.addedModules.push(url); }) };
  constructor() {
    FakeAudioContext.last = this;
  }
  resume = vi.fn(async () => {});
  close = vi.fn(async () => { FakeAudioContext.closed += 1; });
  createGain() {
    return { gain: new FakeAudioParam(), connect: vi.fn(), disconnect: vi.fn() };
  }
  createMediaStreamDestination() {
    return { stream: { id: "fake-dest-stream" } as unknown as MediaStream };
  }
  createMediaStreamSource() {
    return { connect: vi.fn(), disconnect: vi.fn() };
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    this.channelData.push(data);
    return { length, sampleRate, duration: length / sampleRate, getChannelData: () => data };
  }
  createBufferSource() {
    const s = new FakeBufferSource();
    this.sources.push(s);
    return s;
  }
}

export class FakeWorkletNode {
  static last: FakeWorkletNode | null = null;
  port: { onmessage: ((ev: { data: unknown }) => void) | null } = { onmessage: null };
  connect = vi.fn();
  disconnect = vi.fn();
  constructor(public ctx: unknown, public name: string) {
    FakeWorkletNode.last = this;
  }
  /** Post a frame of mic samples from the "audio thread". */
  post(frame: Float32Array) {
    this.port.onmessage?.({ data: frame });
  }
}

export interface FakeTrack { kind: string; enabled: boolean; stop: ReturnType<typeof vi.fn> }

export function fakeMediaDevices(opts: { reject?: Error } = {}) {
  const tracks: FakeTrack[] = [];
  const getUserMedia = vi.fn(async () => {
    if (opts.reject) throw opts.reject;
    const track: FakeTrack = { kind: "audio", enabled: true, stop: vi.fn() };
    tracks.push(track);
    return { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
  });
  return { getUserMedia, tracks };
}
