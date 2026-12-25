import { callErrorText } from "@/lib/aiFailure";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Loader2, Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { ENGINE_NAME, useLiveVoice } from "@/hooks/useLiveVoice";
import { supabase } from "@/integrations/supabase/client";
import { VoiceEnginePicker } from "@/components/assistant/VoiceEnginePicker";
import type { VoiceEngine } from "../../../supabase/functions/_shared/liveVoiceCore";
import { buildPagePayload, serializePagePayload } from "@/lib/pageAiContext";
import { CallOrb } from "@/components/conversation/CallOrb";
import { clock, useCallTimer } from "@/components/conversation/useCallTimer";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { TinyMarkdown } from "@/components/shared/TinyMarkdown";
import { cn } from "@/lib/utils";

/**
 * Live voice mode of the Ask AI assistant — subscribers only (the server
 * enforces it; the gate here is the honest UI for everyone else). Unlike the
 * conversation-practice panel this does NOT auto-start: a voice call costs
 * real money per minute, so it waits for an explicit tap.
 */
export function VoiceTab() {
  const { seed, pageContext } = useAiAssistant();
  const { activeDialect } = useDialect();
  const { user, loading: authLoading } = useAuth();
  const { subscribed, loading: subLoading } = useSubscription();
  const { pathname } = useLocation();
  // Gemini Live by default; an admin may try the other engine per call. The
  // server serves whichever engine the client names, so this gates the picker
  // for tidiness, not safety. One `has_role` lookup, only for a subscriber who
  // can actually open this tab.
  const [isAdmin, setIsAdmin] = useState(false);
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !subscribed) return;
    let live = true;
    void Promise.resolve(supabase.rpc("has_role", { _user_id: userId, _role: "admin" }))
      .then(({ data }) => { if (live) setIsAdmin(data === true); })
      .catch(() => { /* not an admin as far as this UI knows */ });
    return () => { live = false; };
  }, [userId, subscribed]);
  // null: no pick, the server default.
  const [engineChoice, setEngineChoice] = useState<VoiceEngine | null>(null);
  const { status, error, turns, muted, setMuted, start, stop, remainingSeconds, engine } = useLiveVoice({
    engine: isAdmin && engineChoice ? engineChoice : undefined,
  });

  const seconds = useCallTimer(status === "live");
  const last = turns[turns.length - 1];
  const captionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = captionsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  // Closing the panel or switching tabs unmounts this component; the call must
  // not keep running (and billing) with no UI attached to it.
  useEffect(() => () => stop(), [stop]);

  const contextString = useMemo(() => {
    const page = serializePagePayload(buildPagePayload(pathname, pageContext));
    return seed
      ? `The learner opened this call about the sentence: ${[seed.english, seed.arabic].filter(Boolean).join(" — ")}\n${page}`
      : page;
  }, [pathname, pageContext, seed]);

  if (!user && !authLoading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-muted-foreground">سجّل دخولك لتتحدث مع المدرّب.</p>
        <Button asChild>
          <Link to="/auth">سجّل الدخول</Link>
        </Button>
      </div>
    );
  }

  if (subLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!subscribed) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-base font-semibold">المكالمة المباشرة ميزة مدفوعة</p>
        <p className="max-w-xs text-[13px] leading-6 text-muted-foreground">
          تحدّث بالإنجليزية مع المدرّب عن أي شيء على شاشتك، في محادثة حقيقية بلا كتابة، ويشرح لك
          بلهجتك. متوفرة في أي باقة مدفوعة.
        </p>
        <Button asChild>
          <Link to="/pricing">اطّلع على الباقات</Link>
        </Button>
      </div>
    );
  }

  const live = status === "live";
  const connecting = status === "connecting";

  return (
    <>
      <div ref={captionsRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-sm">
        <div className="flex flex-col items-center text-center">
          <CallOrb
            status={status}
            muted={muted}
            speaking={!!last?.partial && last.role === "assistant"}
            // Room for the captions once there are any.
            className={turns.length ? "w-14" : "mt-2 w-24"}
          />
          <p role="status" className="mt-4 text-sm leading-6 text-muted-foreground">
            {turns.length > 0
              ? live && <span className="font-english tabular-nums">{clock(seconds)}</span>
              : live
                ? "ابدأ الحديث…"
                : connecting
                  ? "جارٍ تجهيز المكالمة…"
                  : "ابدأ مكالمة واسأل عن أي شيء في الصفحة."}
          </p>
        </div>

        {error && (
          <p className="mt-3 rounded-2xl border border-destructive px-4 py-3 text-[13px] leading-6 text-destructive">{callErrorText(error)}</p>
        )}

        <div className="mt-3 space-y-4">
          {turns.map((t, i) => (
            <div
              key={i}
              className={cn(
                "max-w-[88%]",
                t.role === "user" && "ms-auto w-fit rounded-3xl bg-card px-4 py-2.5",
                t.partial && "opacity-70",
              )}
            >
              <div className="text-xs leading-5 text-muted-foreground">{t.role === "user" ? "أنت" : "المدرّب"}</div>
              <div data-no-translate dir="auto" className="text-start text-base leading-7">
                {t.role === "assistant" ? (
                  <TinyMarkdown
                    source={t.text}
                    renderEnglishRun={(text) => <TappableEnglishText text={text} source="ask-ai-voice" className="font-medium" />}
                  />
                ) : (
                  t.text
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="shrink-0 space-y-2 border-t border-border p-3">
        {isAdmin && !live && !connecting && (
          <VoiceEnginePicker value={engineChoice ?? engine} onChange={setEngineChoice} />
        )}
        <div className="flex items-center justify-center gap-3">
          {live || connecting ? (
            <>
              <Button
                variant={muted ? "default" : "outline"}
                size="icon"
                onClick={() => setMuted(!muted)}
                disabled={!live}
                aria-label={muted ? "شغّل الميكروفون" : "اكتم الميكروفون"}
              >
                {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>
              <Button onClick={() => stop()} className="gap-2">
                <PhoneOff className="h-4 w-4" />
                أنهِ المكالمة
              </Button>
            </>
          ) : (
            <Button
              onClick={() =>
                start({
                  dialect: activeDialect,
                  difficulty: "intermediate",
                  mode: "assistant",
                  context: contextString,
                })
              }
              className="gap-2"
            >
              <Phone className="h-4 w-4" />
              ابدأ مكالمة صوتية
            </Button>
          )}
        </div>
        <p className="text-center text-xs leading-5 text-muted-foreground">
          {typeof remainingSeconds === "number" && (
            <>
              <span className={cn(remainingSeconds < 300 && "font-medium text-destructive")}>
                تبقّى لك {Math.floor(remainingSeconds / 60)} دقيقة هذا الشهر
              </span>
              {" · "}
            </>
          )}
          يرى المدرّب ما على شاشتك. <span data-no-translate>{ENGINE_NAME[engine]}</span>
        </p>
      </div>
    </>
  );
}
