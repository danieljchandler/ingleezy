import { useEffect, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { LevelMeter } from "@/components/pronunciation/LevelMeter";
import { Button } from "@/components/ui/button";
import type { useMonologueRecorder } from "@/hooks/useMonologueRecorder";
import { formatClock, MAX_TAKE_SECONDS, PLAN_SECONDS } from "@/lib/monologueTasks";

interface TakeRecorderProps {
  recorder: ReturnType<typeof useMonologueRecorder>;
  aim: number;
  scoring: boolean;
  onStart: () => void;
}

/**
 * Time to think, then the record button, then the clock.
 *
 * The countdown never starts the recording by itself: a microphone that opens
 * without a tap is a surprise, and on iOS it is refused.
 */
export function TakeRecorder({ recorder, aim, scoring, onStart }: TakeRecorderProps) {
  const [planLeft, setPlanLeft] = useState(PLAN_SECONDS);
  const waiting = !recorder.isRecording && !scoring;

  useEffect(() => {
    if (!waiting || planLeft <= 0) return;
    const tick = setTimeout(() => setPlanLeft((s) => s - 1), 1000);
    return () => clearTimeout(tick);
  }, [waiting, planLeft]);

  if (scoring) {
    return (
      <p role="status" className="flex min-h-28 items-center justify-center gap-3 text-[15px]">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        نستمع إلى كلامك…
      </p>
    );
  }

  if (recorder.isRecording) {
    const elapsed = recorder.elapsedMs / 1000;
    return (
      <div className="text-center">
        <p role="timer" className="text-5xl font-semibold tabular-nums leading-tight" dir="ltr">
          {formatClock(elapsed)}
        </p>
        <p className="mt-1 text-[15px] leading-7 text-muted-foreground">
          {elapsed >= aim ? "وصلت إلى هدفك. أكمل أو توقّف." : `حاول أن تصل إلى ${aim} ثانية`}
        </p>
        <LevelMeter level={recorder.level} className="mx-auto mt-4 max-w-xs" />
        <Button size="lg" className="mt-5 min-w-44" onClick={() => recorder.stop()}>
          <Square className="h-4 w-4 fill-current" aria-hidden />
          أوقف التسجيل
        </Button>
      </div>
    );
  }

  return (
    <div className="text-center">
      <p className="text-[15px] leading-7 text-muted-foreground">
        {planLeft > 0 ? `فكّر في جوابك: ${planLeft}` : "جاهز؟ ابدأ الكلام."}
      </p>
      <Button
        size="lg"
        className="mt-3 min-w-44 bg-accent text-accent-foreground hover:bg-accent/90"
        onClick={onStart}
      >
        <Mic className="h-5 w-5" aria-hidden />
        ابدأ التسجيل
      </Button>
      <p className="mt-3 text-[13px] leading-6 text-muted-foreground">{`يتوقّف التسجيل وحده بعد ${MAX_TAKE_SECONDS} ثانية.`}</p>
      {recorder.failed && (
        <p role="alert" className="mt-2 text-[15px] leading-7">
          {recorder.failed === "denied"
            ? "الميكروفون مغلق. اسمح به من إعدادات المتصفح ثم حاول مرة أخرى."
            : "تعذّر تشغيل الميكروفون على هذا الجهاز."}
        </p>
      )}
    </div>
  );
}
