import { useEffect, useRef, useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAzureTTS } from "@/hooks/useAzureTTS";

interface SpeakEnglishProps {
  text: string;
  /** What the button is for, e.g. «اسمعها منطوقة صحيحاً». */
  label: string;
  className?: string;
}

/**
 * Hear an English word or line, in an English voice whatever the learner's
 * dialect. Nothing is synthesised until it is asked for.
 */
export function SpeakEnglish({ text, label, className }: SpeakEnglishProps) {
  const [requested, setRequested] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const { ttsUrl, isLoading, regenerate } = useAzureTTS({ text, voice: "en-US-JennyNeural", skip: !requested });

  useEffect(() => {
    if (!ttsUrl) return;
    audio.current ??= new Audio();
    audio.current.src = ttsUrl;
    void audio.current.play().catch(() => {
      // The browser refused to start sound by itself; the button still works.
    });
    return () => audio.current?.pause();
  }, [ttsUrl]);

  const play = () => {
    if (!requested) setRequested(true);
    else if (!ttsUrl) regenerate();
    else if (audio.current) {
      audio.current.currentTime = 0;
      void audio.current.play().catch(() => {});
    }
  };

  return (
    <Button type="button" variant="ghost" size="icon" className={className} onClick={play} disabled={isLoading} title={label} aria-label={label}>
      {isLoading ? <Loader2 className="animate-spin" aria-hidden /> : <Volume2 aria-hidden />}
    </Button>
  );
}
