// LiveVoicePanel — push-to-talk-free voice call panel for the Conversation
// Simulator. Mic is hot whenever the session is "live"; user can mute or end.
// Streams partial transcripts inline; final turns get pushed back to the
// parent for inclusion in the saved chat log.

import { callErrorText } from "@/lib/aiFailure";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { DIALECT_LABELS, dialectModuleOf } from "@/config";
import { cn } from "@/lib/utils";
import { arCount } from "@/lib/strings";
import { CallOrb } from "./CallOrb";
import { clock, useCallTimer } from "./useCallTimer";
import { ENGINE_NAME, useLiveVoice } from "@/hooks/useLiveVoice";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";

interface Props {
  dialect: string;
  difficulty: string;
  topicHint?: string;
  onTurnFinalized?: (turn: { role: "user" | "assistant"; text: string }) => void;
  onExitLive: () => void;
}

export function LiveVoicePanel({
  dialect,
  difficulty,
  topicHint,
  onTurnFinalized,
  onExitLive,
}: Props) {
  const { status, error, turns, muted, setMuted, start, stop, engine } = useLiveVoice({
    onTurnFinalized,
  });

  const [ended, setEnded] = useState(false);
  const seconds = useCallTimer(status === "live");
  const last = turns[turns.length - 1];
  const captionsRef = useRef<HTMLDivElement>(null);
  const dial = () => start({ dialect, difficulty, topicHint });

  // Follow the captions down as they arrive.
  useEffect(() => {
    const el = captionsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  // Auto-start when mounted.
  useEffect(() => {
    dial();
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusLabel = useMemo(() => {
    switch (status) {
      case "connecting": return "جارٍ الاتصال…";
      case "live": return muted ? "الميكروفون مكتوم" : "أستمع إليك";
      case "ending": return "جارٍ الإنهاء…";
      case "error": return "انقطع الاتصال";
      default: return "في الانتظار";
    }
  }, [status, muted]);

  // Hanging up on a call nobody spoke in is just leaving; one with something
  // in it closes on what was said.
  const handleEnd = () => {
    stop();
    if (turns.length === 0) onExitLive();
    else setEnded(true);
  };

  if (ended) {
    const spoken = turns.filter((t) => t.role === "user").length;
    return (
      <section aria-label="ملخص المكالمة" className="rounded-[28px] bg-card p-5">
        <h2 className="text-[22px] font-semibold leading-8">انتهت المكالمة</h2>
        <dl className="mt-4 flex gap-8">
          <div>
            <dt className="text-[13px] leading-5 text-muted-foreground">المدة</dt>
            <dd className="font-english text-4xl font-extrabold tabular-nums leading-tight">{clock(seconds)}</dd>
          </div>
          <div>
            <dt className="text-[13px] leading-5 text-muted-foreground">تكلّمت</dt>
            <dd className="text-xl font-semibold leading-[3rem]">
              {spoken === 0
                ? "لم تتكلم بعد"
                : arCount(spoken, { one: "مرة واحدة", two: "مرتين", few: "مرات", many: "مرة" })}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-[15px] leading-6 text-muted-foreground">
          كل ما قيل محفوظ في المحادثة. أكملها كتابةً لتعيد قراءته وتحفظ منه ما يعجبك.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button onClick={onExitLive}>أكمل كتابةً</Button>
          <Button
            variant="outline"
            onClick={() => {
              setEnded(false);
              dial();
            }}
          >
            <Phone />
            اتصل من جديد
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="مكالمة مع المعلّم" className="flex flex-1 flex-col">
      <div className="flex flex-col items-center px-5 pb-5 pt-4 text-center">
        <CallOrb status={status} muted={muted} speaking={!!last?.partial && last.role === "assistant"} className="w-32" />
        <p role="status" className="mt-5 font-heading text-[22px] font-semibold leading-8">
          {statusLabel}
        </p>
        <p className="flex items-center gap-2 text-[13px] leading-5 text-muted-foreground">
          <span>{`مكالمة مباشرة • ${DIALECT_LABELS[dialectModuleOf(dialect)]}`}</span>
          {seconds > 0 && <span className="font-english tabular-nums">{clock(seconds)}</span>}
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-4">
        {error && (
          <p className="rounded-2xl border border-destructive px-4 py-3 text-sm leading-6 text-destructive">{callErrorText(error)}</p>
        )}

        {/* Captions */}
        <div ref={captionsRef} className="flex max-h-[40dvh] min-h-[160px] flex-1 flex-col gap-4 overflow-y-auto border-y border-border py-4">
          {turns.length === 0 ? (
            <p className="m-auto py-8 text-center text-sm text-muted-foreground">
              {status === "live"
                ? "ابدأ الكلام بالإنجليزية…"
                : status === "connecting"
                ? "جارٍ تجهيز المكالمة…"
                : "اضغط «إنهاء المكالمة» للخروج."}
            </p>
          ) : (
            turns.map((t, i) => (
              <div
                key={i}
                data-turn={t.role}
                className={cn(
                  "max-w-[90%]",
                  t.role === "user" ? "self-end rounded-3xl bg-card px-4 py-2.5" : "self-start",
                  t.partial && "opacity-70",
                )}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-xs leading-5 text-muted-foreground">
                  <span>{t.role === "user" ? "أنت" : "المعلّم"}</span>
                  {t.role === "assistant" && t.hasDialectDrift && (
                    <span className="rounded border border-current px-1.5 text-destructive">
                      خرج عن الإنجليزية
                    </span>
                  )}
                </div>
                {t.role === "assistant" ? (
                  <TappableEnglishText text={t.text} source="conversation-live" className="text-lg font-medium leading-7" />
                ) : (
                  <div dir="auto" data-no-translate className="font-english text-base leading-6">{t.text}</div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-3">
          <Button
            variant={muted ? "default" : "outline"}
            size="icon"
            className="h-14 w-14 shrink-0"
            onClick={() => setMuted(!muted)}
            disabled={status !== "live"}
            aria-label={muted ? "إلغاء الكتم" : "كتم الميكروفون"}
          >
            {muted ? <MicOff className="!size-6" /> : <Mic className="!size-6" />}
          </Button>
          <Button
            onClick={handleEnd}
            className="h-14 flex-1 gap-2 text-base font-semibold sm:flex-none sm:px-8"
          >
            <PhoneOff className="h-5 w-5" />
            إنهاء المكالمة
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          <span data-no-translate>{ENGINE_NAME[engine]}</span> · الأفضل على Chrome أو Edge أو Safari.
        </p>
      </div>
    </section>
  );
}
