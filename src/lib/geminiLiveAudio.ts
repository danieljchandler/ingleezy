// geminiLiveAudio — the browser-audio half of the Gemini Live client: the
// microphone through an AudioWorklet to 16 kHz PCM chunks, and the queue that
// plays 24 kHz PCM back gaplessly. Everything takes its AudioContext from the
// caller, so tests drive it with a fake and no sound hardware.

import {
  AUDIO_CHUNK_SAMPLES,
  Chunker,
  GEMINI_INPUT_SAMPLE_RATE,
  PlaybackClock,
  Resampler,
  int16ToFloat,
} from "@/lib/geminiLiveProtocol";

/**
 * The capture worklet is a static file in `public/`, served from the site's own
 * origin. No CSP `worker-src` / `script-src` is set (vercel.json and
 * public/_headers send only `frame-ancestors`), and the service worker only
 * intercepts navigations, hashed assets and audio, so a plain /…js passes
 * straight through. If a `worker-src` is ever added it needs 'self'.
 */
export const CAPTURE_WORKLET_URL = "/gemini-pcm-capture.worklet.js";
export const CAPTURE_PROCESSOR_NAME = "gemini-pcm-capture";

export function supportsAudioWorklet(ctx: { audioWorklet?: unknown } | null | undefined): boolean {
  return typeof AudioWorkletNode !== "undefined" && !!ctx && !!ctx.audioWorklet;
}

export interface CaptureHandle {
  setMuted(muted: boolean): void;
  stop(): void;
}

/**
 * Open the microphone and stream it out as 16 kHz mono Int16 chunks.
 * The worklet only forwards the raw frames at the context's rate; resampling
 * and chunking happen here (pure, tested) rather than in the worklet thread.
 */
export async function startMicCapture(
  ctx: AudioContext,
  onChunk: (chunk: Int16Array) => void,
  mediaDevices: Pick<MediaDevices, "getUserMedia"> = navigator.mediaDevices,
): Promise<CaptureHandle> {
  await ctx.audioWorklet.addModule(CAPTURE_WORKLET_URL);
  const stream = await mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  try {
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, CAPTURE_PROCESSOR_NAME, { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    // A worklet only runs while it is connected to something; a zero gain keeps
    // the mic from being played back.
    const silent = ctx.createGain();
    silent.gain.value = 0;
    source.connect(node);
    node.connect(silent);
    silent.connect(ctx.destination);

    const resampler = new Resampler(ctx.sampleRate, GEMINI_INPUT_SAMPLE_RATE);
    const chunker = new Chunker(AUDIO_CHUNK_SAMPLES);
    let muted = false;
    let stopped = false;
    node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (stopped || muted || !(event.data instanceof Float32Array)) return;
      for (const chunk of chunker.push(resampler.process(event.data))) onChunk(chunk);
    };

    return {
      setMuted(next) {
        muted = next;
        for (const track of stream.getAudioTracks()) track.enabled = !next;
      },
      stop() {
        if (stopped) return;
        stopped = true;
        try { node.port.onmessage = null; } catch { /* noop */ }
        try { source.disconnect(); } catch { /* noop */ }
        try { node.disconnect(); } catch { /* noop */ }
        try { silent.disconnect(); } catch { /* noop */ }
        for (const track of stream.getTracks()) {
          try { track.stop(); } catch { /* noop */ }
        }
      },
    };
  } catch (e) {
    // Never leave the recording indicator lit on a failed setup.
    for (const track of stream.getTracks()) {
      try { track.stop(); } catch { /* noop */ }
    }
    throw e;
  }
}

export interface PlayerHandle {
  enqueue(pcm: Int16Array, sampleRate: number): void;
  /** Barge-in: stop what is playing and drop what is queued, now. */
  flush(): void;
  close(): void;
  /** The model's voice, for the orb. Null where the context cannot make one. */
  stream: MediaStream | null;
}

export function createPcmPlayer(ctx: AudioContext): PlayerHandle {
  const clock = new PlaybackClock();
  const active = new Set<AudioBufferSourceNode>();
  const out = ctx.createGain();
  out.connect(ctx.destination);
  let stream: MediaStream | null = null;
  try {
    const tap = ctx.createMediaStreamDestination();
    out.connect(tap);
    stream = tap.stream;
  } catch { /* the orb just stays quiet */ }

  return {
    stream,
    enqueue(pcm, sampleRate) {
      if (pcm.length === 0) return;
      const buffer = ctx.createBuffer(1, pcm.length, sampleRate);
      buffer.getChannelData(0).set(int16ToFloat(pcm));
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.onended = () => {
        active.delete(source);
        try { source.disconnect(); } catch { /* noop */ }
      };
      active.add(source);
      source.start(clock.schedule(ctx.currentTime, buffer.duration));
    },
    flush() {
      for (const source of active) {
        source.onended = null;
        try { source.stop(); } catch { /* already ended */ }
        try { source.disconnect(); } catch { /* noop */ }
      }
      active.clear();
      clock.reset();
    },
    close() {
      this.flush();
      try { out.disconnect(); } catch { /* noop */ }
    },
  };
}
