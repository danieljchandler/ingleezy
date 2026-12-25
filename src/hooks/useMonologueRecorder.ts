/**
 * Records a take of up to a minute.
 *
 * useShadowRecorder is for a few seconds of repeating and stops at the first
 * silence, which here would cut a learner off for thinking. This one stops only
 * when they say so or the time is up, and keeps a clock the page can show.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type TakeEnd = "manual" | "timeout" | "no-audio";

interface StartOptions {
  maxDurationMs: number;
  /** Once, when recording ends. The blob is null when nothing was said. */
  onComplete: (blob: Blob | null, reason: TakeEnd, durationMs: number) => void;
}

/** Loudness above this means somebody spoke. */
const SPEECH_THRESHOLD = 0.02;
const MIN_BLOB_BYTES = 4096;
const CLOCK_TICK_MS = 250;
/** Safari records only MP4; the others only WebM. */
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

export function useMonologueRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [failed, setFailed] = useState<"denied" | "unavailable" | null>(null);

  const recorder = useRef<MediaRecorder | null>(null);
  const release = useRef<() => void>(() => {});
  const reason = useRef<TakeEnd>("manual");
  const gone = useRef(false);
  const starting = useRef(false);

  const stop = useCallback((why: TakeEnd = "manual") => {
    if (recorder.current?.state !== "recording") return;
    reason.current = why;
    recorder.current.stop();
  }, []);

  const start = useCallback(
    async ({ maxDurationMs, onComplete }: StartOptions) => {
      if (starting.current || recorder.current) return;
      starting.current = true;
      setFailed(null);
      setElapsedMs(0);
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        // Left the page while the permission prompt was up: let the microphone go.
        if (gone.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const live = stream;
        const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
        const take = new MediaRecorder(live, mimeType ? { mimeType } : undefined);
        const chunks: Blob[] = [];
        let spoke = false;
        let frame = 0;

        const Ctx =
          window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(live).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);
        const meter = () => {
          analyser.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
          setLevel(Math.min(1, rms * 6));
          if (rms > SPEECH_THRESHOLD) spoke = true;
          frame = requestAnimationFrame(meter);
        };
        frame = requestAnimationFrame(meter);

        const startedAt = performance.now();
        const clock = setInterval(() => setElapsedMs(Math.round(performance.now() - startedAt)), CLOCK_TICK_MS);
        const cap = setTimeout(() => stop("timeout"), maxDurationMs);
        release.current = () => {
          cancelAnimationFrame(frame);
          clearInterval(clock);
          clearTimeout(cap);
          live.getTracks().forEach((t) => t.stop());
          void ctx.close().catch(() => {});
          recorder.current = null;
          release.current = () => {};
        };

        take.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        take.onstop = () => {
          const blob = new Blob(chunks, { type: take.mimeType || mimeType || "audio/webm" });
          const durationMs = Math.round(performance.now() - startedAt);
          release.current();
          // Nobody is there to hear about a take the page left behind.
          if (gone.current) return;
          setLevel(0);
          setIsRecording(false);
          const empty = !spoke || blob.size < MIN_BLOB_BYTES;
          onComplete(empty ? null : blob, empty ? "no-audio" : reason.current, durationMs);
        };

        reason.current = "manual";
        recorder.current = take;
        take.start(1000);
        setIsRecording(true);
      } catch (err) {
        release.current();
        stream?.getTracks().forEach((t) => t.stop());
        if (gone.current) return;
        setIsRecording(false);
        setFailed(err instanceof Error && err.name === "NotAllowedError" ? "denied" : "unavailable");
      } finally {
        starting.current = false;
      }
    },
    [stop],
  );

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      release.current();
    };
  }, []);

  return { start, stop, isRecording, elapsedMs, level, failed };
}
