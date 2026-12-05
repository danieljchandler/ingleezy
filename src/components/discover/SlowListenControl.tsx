import { useCallback, useEffect, useRef, useState } from "react";
import { Turtle, Square } from "lucide-react";
import { cn } from "@/lib/utils";

export const SLOW_LISTEN_RATES = [0.75, 0.5] as const;
export type SlowListenRate = (typeof SLOW_LISTEN_RATES)[number];

interface SlowListenControlProps {
  /** The clip's own audio file. Without one there is nothing to slow. */
  audioUrl: string | null;
  /** The phrase to replay, in milliseconds. */
  startMs?: number;
  endMs?: number;
  /** Called before the slow replay starts: park the synced player here. */
  onBeforePlay?: () => void;
  /** Factory for the audio element, so tests can hand in a fake. */
  createAudio?: (url: string) => HTMLAudioElement;
  className?: string;
}

/**
 * Replay the current phrase's audio slowly — listening only.
 *
 * Ported from Hikaya. Deliberately NOT the synced player: TikTok's player/v1
 * iframe accepts no rate command, so slowing the hidden audio that drives it
 * dragged the picture further out of sync every second. This plays one
 * phrase on its own <audio> element while the synced pair sits paused, then
 * stops at the phrase's end.
 */
export function SlowListenControl({
  audioUrl,
  startMs,
  endMs,
  onBeforePlay,
  createAudio = (url) => new Audio(url),
  className,
}: SlowListenControlProps) {
  const [rate, setRate] = useState<SlowListenRate>(0.75);
  const [listening, setListening] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const srcRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const a = audioRef.current;
    if (a && !a.paused) a.pause();
    setListening(false);
  }, []);

  // A new clip or phrase: never let the old one keep playing.
  useEffect(() => stop, [audioUrl, startMs, stop]);
  useEffect(() => {
    if (audioUrl !== srcRef.current) {
      audioRef.current = null;
      srcRef.current = null;
    }
  }, [audioUrl]);

  const play = useCallback(() => {
    if (!audioUrl || startMs === undefined) return;
    stop();
    onBeforePlay?.();
    let a = audioRef.current;
    if (!a || srcRef.current !== audioUrl) {
      a = createAudio(audioUrl);
      a.preload = "auto";
      audioRef.current = a;
      srcRef.current = audioUrl;
    }
    const clip = a;
    clip.playbackRate = rate;
    clip.currentTime = startMs / 1000;
    Promise.resolve(clip.play())
      .then(() => {
        setListening(true);
        timerRef.current = setInterval(() => {
          const curMs = (clip.currentTime || 0) * 1000;
          if (clip.paused || clip.ended || (endMs !== undefined && curMs >= endMs)) stop();
        }, 50);
      })
      .catch(() => setListening(false));
  }, [audioUrl, startMs, endMs, rate, onBeforePlay, createAudio, stop]);

  const disabled = !audioUrl || startMs === undefined;

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <button
        type="button"
        onClick={listening ? stop : play}
        disabled={disabled}
        aria-pressed={listening}
        className="flex h-8 items-center gap-1.5 rounded-full bg-card px-3 text-sm text-primary shadow-card disabled:opacity-40"
      >
        {listening ? <Square className="h-3.5 w-3.5" aria-hidden /> : <Turtle className="h-4 w-4" aria-hidden />}
        {listening ? "أوقف" : "استمع ببطء"}
      </button>
      <div role="group" aria-label="سرعة الاستماع البطيء" className="flex items-center">
        {SLOW_LISTEN_RATES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rate === r}
            onClick={() => setRate(r)}
            className={cn(
              "h-8 rounded-full px-2 font-english text-xs tabular-nums",
              rate === r ? "font-bold text-primary" : "text-muted-foreground",
            )}
          >
            {r}×
          </button>
        ))}
      </div>
    </div>
  );
}

export default SlowListenControl;
