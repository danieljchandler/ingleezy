import { useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { englishSpeechUrl } from "@/lib/englishSpeech";
import { cn } from "@/lib/utils";

/** Whatever line is sounding now: a second one stops it rather than talking over it. */
let stopCurrent: (() => void) | null = null;

/**
 * Hear one line of English: its own recording when there is one, otherwise the
 * model voice, fetched on the tap and never before. A line that cannot be
 * voiced stays quiet, since the text is still there to read.
 */
export function SpeakButton({
  text,
  url,
  label = "استمع إلى الجملة",
  className,
}: {
  text: string;
  url?: string | null;
  label?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0);

  const stop = useRef(() => {
    run.current += 1;
    audio.current?.pause();
    audio.current = null;
    setState("idle");
  }).current;

  useEffect(
    () => () => {
      run.current += 1;
      audio.current?.pause();
      if (stopCurrent === stop) stopCurrent = null;
    },
    [stop],
  );

  const toggle = async () => {
    if (state !== "idle") {
      stop();
      return;
    }
    stopCurrent?.();
    stopCurrent = stop;
    const mine = ++run.current;
    setState("loading");
    try {
      const src = url || (await englishSpeechUrl(text));
      if (run.current !== mine) return;
      const next = new Audio(src);
      audio.current = next;
      next.onended = () => run.current === mine && setState("idle");
      setState("playing");
      await next.play();
    } catch {
      if (run.current === mine) setState("idle");
    }
  };

  const Icon = state === "loading" ? Loader2 : state === "playing" ? Square : Volume2;
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-label={state === "playing" ? "أوقف الصوت" : label}
      className={cn(
        "grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        state === "playing" && "bg-muted text-foreground",
        className,
      )}
    >
      <Icon className={cn("h-5 w-5", state === "loading" && "animate-spin")} aria-hidden />
    </button>
  );
}
