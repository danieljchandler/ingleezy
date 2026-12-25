import { AlertCircle, Loader2, Mic, Radio } from "lucide-react";
import type { useLiveVoice } from "@/hooks/useLiveVoice";
import { cn } from "@/lib/utils";

/**
 * The face of a voice call: one red block that says what the call is doing.
 *
 * Red while the line is open, plain while it is not. It breathes while the
 * tutor is speaking, read from the transcript the engine already sends, so it
 * needs no audio analysis of its own.
 */
export function CallOrb({
  status,
  muted,
  speaking,
  className,
}: {
  status: ReturnType<typeof useLiveVoice>["status"];
  muted: boolean;
  /** The tutor is in the middle of a line. */
  speaking: boolean;
  className?: string;
}) {
  const live = status === "live";
  const icon = "h-2/5 w-2/5";
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid aspect-square place-items-center rounded-[32%] transition-colors duration-300",
        live && !muted ? "bg-accent text-accent-foreground" : "bg-muted text-foreground",
        className,
      )}
    >
      {live && speaking && (
        <span className="absolute -inset-2 animate-pulse rounded-[34%] border-[3px] border-accent motion-reduce:animate-none" />
      )}
      {status === "connecting" || status === "ending" ? (
        <Loader2 className={cn(icon, "animate-spin")} />
      ) : live ? (
        <Radio className={cn(icon, muted ? "text-muted-foreground" : "animate-pulse motion-reduce:animate-none")} />
      ) : status === "error" ? (
        <AlertCircle className={cn(icon, "text-destructive")} />
      ) : (
        <Mic className={icon} />
      )}
    </span>
  );
}
