import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { toast } from "sonner";
import { sayLine, stopSaying } from "@/lib/lessonVoice";
import type { LessonVoice } from "@/lib/lessonContent";
import { cn } from "@/lib/utils";

interface SayButtonProps {
  text: string;
  voice?: LessonVoice;
  /** The round one on a word card; the plain one sits beside a line. */
  large?: boolean;
  className?: string;
}

/** Hear an English word or line, once per tap. */
export function SayButton({ text, voice, large = false, className }: SayButtonProps) {
  const [saying, setSaying] = useState(false);
  useEffect(() => stopSaying, []);

  const say = async () => {
    setSaying(true);
    try {
      await sayLine(text, { voice });
    } catch {
      toast.error("لا يوجد صوت إنجليزي على هذا الجهاز");
    } finally {
      setSaying(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void say()}
      aria-label={`اسمع: ${text}`}
      aria-busy={saying}
      className={cn(
        "grid shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        large ? "h-14 w-14" : "h-11 w-11",
        saying ? "bg-primary text-primary-foreground" : large ? "bg-muted hover:bg-border" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      <Volume2 className={large ? "h-6 w-6" : "h-5 w-5"} aria-hidden />
    </button>
  );
}
