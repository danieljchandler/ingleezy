import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Flag, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { TinyMarkdown } from "@/components/shared/TinyMarkdown";
import { Button } from "@/components/ui/button";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { englishSpeechUrl } from "@/lib/englishSpeech";
import { splitLatinRuns } from "@/lib/latinRuns";
import { isSceneLine, scenePresets } from "@/lib/roleplayScenes";
import { hasSceneMarkers, parseTutorReply } from "../../../supabase/functions/_shared/roleplaySceneCore";
import { AssistantActionCards } from "./AssistantActionCards";
import { Composer } from "./Composer";
import { SceneDebriefCard, SceneHeader, ScenePicker, TutorLine } from "./RoleplayScene";
import { SavePhraseDialog } from "./SavePhraseDialog";
import { ThinkingBubble } from "./ThinkingBubble";
import { useAssistantChat, type ChatFailure } from "./useAssistantChat";

/** The longest stretch of English in a reply: what "save the phrase" starts from. */
function englishToSave(text: string): string | null {
  const runs = splitLatinRuns(text)
    .filter((run) => run.latin)
    .map((run) => run.text);
  const longest = runs.sort((a, b) => b.length - a.length)[0];
  return longest && longest.length > 1 ? longest : null;
}

const SUGGESTED_SEEDED = ["لماذا تُرجمت هكذا؟", "اشرح لي القاعدة", "زدني تفاصيل", "أعطني بدائل أخرى"];
const SUGGESTED_PAGE = ["ما الذي أمامي؟", "اشرحها لي ببساطة", "اختبرني فيها", "ماذا أتعلّم بعدها؟"];

/** Questions the learner finishes: the stem goes into the box. */
const STARTERS = [
  { label: "كيف أقول…", stem: "كيف أقول بالإنجليزية: " },
  { label: "ما معنى…", stem: "ما معنى " },
  { label: "هل هذا مهذّب؟", stem: "هل من المهذّب أن أقول: " },
];

const CHIP =
  "rounded-full border border-foreground/40 px-3.5 py-2 text-[13px] leading-5 transition-colors hover:border-foreground hover:bg-muted coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

interface ChatTabProps {
  /** Fired when the composer takes focus, so a peeking sheet can expand first. */
  onComposerFocus?: () => void;
  /** Fired when an action card opened a page behind the panel. */
  onNavigate?: () => void;
}

export function ChatTab({ onComposerFocus, onNavigate }: ChatTabProps = {}) {
  const { seed, messages, actions, scenes } = useAiAssistant();
  const { activeDialect } = useDialect();
  const { user, loading: authLoading } = useAuth();
  const chat = useAssistantChat();
  const { loading, failure, activeScene, send, startScene } = chat;
  const [input, setInput] = useState("");
  const [picking, setPicking] = useState(false);
  const [phraseToSave, setPhraseToSave] = useState<string | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  // Replies already reported this session.
  const [reported, setReported] = useState<ReadonlySet<number>>(new Set());
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Whether the thread is parked at the bottom. A reply arrives a word at a
  // time, and following every one would undo scrolling up to re-read its start.
  const pinnedRef = useRef(true);

  // A learner's flag goes to the native-review queue, not straight into
  // training data: natives decide what was actually wrong.
  const report = useCallback(
    async (index: number, content: string) => {
      setReported((prev) => new Set(prev).add(index));
      const { error } = await supabase.functions.invoke("report-content", {
        body: { kind: "assistant_message", dialect: activeDialect, text: content },
      });
      if (error) {
        setReported((prev) => new Set([...prev].filter((i) => i !== index)));
        toast.error("لم يصل البلاغ، حاول بعد قليل.");
        return;
      }
      toast.success("شكراً، سيراجعها متحدث أصلي.");
    },
    [activeDialect],
  );

  const playLine = useCallback(async (index: number, text: string) => {
    audioRef.current?.pause();
    setPlaying(index);
    const done = () => setPlaying((now) => (now === index ? null : now));
    try {
      const audio = new Audio(await englishSpeechUrl(text));
      audioRef.current = audio;
      audio.onended = done;
      await audio.play();
    } catch {
      done();
      toast.error("تعذّر تشغيل الصوت");
    }
  }, []);
  useEffect(() => () => audioRef.current?.pause(), []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, actions, scenes, failure, picking]);

  const ask = (text: string) => {
    pinnedRef.current = true;
    setInput("");
    setPicking(false);
    void send(text);
  };

  if (!user && !authLoading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="max-w-xs text-sm leading-6 text-muted-foreground">سجّل دخولك لتسأل المدرّب عن أي شيء تراه في التطبيق.</p>
        <Button asChild>
          <Link to="/auth">سجّل الدخول</Link>
        </Button>
      </div>
    );
  }

  const beginScene: typeof startScene = (scene) => {
    pinnedRef.current = true;
    setPicking(false);
    startScene(scene);
  };

  return (
    <>
      {activeScene && <SceneHeader scene={activeScene.scene} onEnd={chat.endScene} busy={loading} />}

      {/* min-h-0 so this can shrink inside the sheet's bounded column. */}
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3"
      >
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-[13px] leading-5 text-muted-foreground">
              {seed ? "اسأل عن المعنى أو القواعد أو البدائل." : "اسأل عمّا في الصفحة، أو عن أي شيء في الإنجليزية."}
            </p>
            <div className="flex flex-wrap gap-2">
              {(seed ? SUGGESTED_SEEDED : SUGGESTED_PAGE).map((text) => (
                <button key={text} type="button" onClick={() => ask(text)} className={CHIP}>
                  {text}
                </button>
              ))}
            </div>
            {!seed && (
              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                {STARTERS.map(({ label, stem }) => (
                  <button
                    key={label}
                    type="button"
                    className={CHIP}
                    onClick={() => {
                      setInput(stem);
                      // After the value lands, so the caret goes to its end.
                      requestAnimationFrame(() => {
                        const el = composerRef.current;
                        el?.focus();
                        el?.setSelectionRange(el.value.length, el.value.length);
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
                <button type="button" className={CHIP} aria-expanded={picking} onClick={() => setPicking((open) => !open)}>
                  مثّل معي موقفاً
                </button>
              </div>
            )}
            {!seed && picking && <ScenePicker presets={scenePresets(chat.level)} onPick={beginScene} />}
          </div>
        )}

        {messages.map((m, i) => {
          const streaming = loading && i === messages.length - 1;
          const debriefs = scenes
            .filter((run) => run.end === i + 1 && run.debrief)
            .map((run) => (
              <SceneDebriefCard
                key={run.id}
                scene={run.scene}
                state={run.debrief!}
                onRetry={() => chat.retryDebrief(run)}
                onReplay={activeScene || loading ? undefined : () => beginScene(run.scene)}
              />
            ));
          if (m.role === "user") {
            return (
              <Fragment key={i}>
                <p
                  data-no-translate
                  dir="auto"
                  className="ms-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-ee-md bg-primary px-4 py-2.5 text-start text-sm leading-6 text-primary-foreground"
                >
                  {m.content}
                </p>
                {debriefs}
              </Fragment>
            );
          }
          // In a scene, or carrying a scene's markers: one reopened from
          // history, where the scene itself is not kept.
          const line =
            scenes.some((run) => isSceneLine(run, i)) || hasSceneMarkers(m.content) ? parseTutorReply(m.content) : null;
          const savable = !line && !streaming ? englishToSave(m.content) : null;
          return (
            <Fragment key={i}>
              <div className="me-4 text-sm leading-7">
                {!m.content || (line && !line.body && !line.correction) ? (
                  <ThinkingBubble />
                ) : line ? (
                  <TutorLine line={line} playing={playing === i} onPlay={streaming ? undefined : () => void playLine(i, line.body)} />
                ) : (
                  <div data-no-translate>
                    <TinyMarkdown
                      source={m.content}
                      renderEnglishRun={(text) => (
                        <TappableEnglishText text={text} source="ask-ai" sentenceArabic={seed?.arabic} className="font-medium" />
                      )}
                    />
                  </div>
                )}
                {m.content && !streaming && (
                  <div className="-ms-2 flex flex-wrap items-center">
                    {savable && (
                      <Button type="button" variant="ghost" size="sm" className={REPLY_KEY} onClick={() => setPhraseToSave(savable)}>
                        <Bookmark />
                        احفظ العبارة
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={REPLY_KEY}
                      disabled={reported.has(i)}
                      onClick={() => void report(i, m.content)}
                    >
                      <Flag />
                      {reported.has(i) ? "أُبلغ عنه" : "أبلغ عن خطأ"}
                    </Button>
                  </div>
                )}
                {actions[i] && !streaming && (
                  <AssistantActionCards actions={actions[i]} onStartScene={beginScene} onNavigate={onNavigate} />
                )}
              </div>
              {debriefs}
            </Fragment>
          );
        })}

        {failure && !loading && <FailureCard failure={failure} onRetry={chat.retry} />}
      </div>

      <SavePhraseDialog
        open={phraseToSave !== null}
        onOpenChange={(open) => !open && setPhraseToSave(null)}
        initialEnglish={phraseToSave ?? ""}
      />

      <div className="shrink-0 px-3 pb-3 pt-1">
        <Composer
          ref={composerRef}
          value={input}
          onValueChange={setInput}
          onSubmit={() => ask(input)}
          onFocus={onComposerFocus}
          busy={loading}
          onStop={chat.stop}
          placeholder={activeScene ? "قل دورك بالإنجليزية…" : "اكتب سؤالك…"}
          label={activeScene ? "دورك في المشهد" : "سؤالك للمعلّم"}
          dictationLanguage={activeScene ? "en" : undefined}
        />
      </div>
    </>
  );
}

const REPLY_KEY = "gap-1.5 px-2 text-xs font-normal text-muted-foreground coarse:min-h-11 [&_svg]:size-3.5";

function FailureCard({ failure, onRetry }: { failure: ChatFailure; onRetry: () => void }) {
  return (
    <div role="status" className="me-4 rounded-2xl border border-border px-4 py-3 text-sm leading-6">
      {failure.kind === "cap" ? (
        <>
          <p className="font-semibold">بلغت حدّك المجاني اليوم</p>
          <p className="text-[13px] text-muted-foreground">يعود المعلّم غداً، أو رقِّ اشتراكك لتكمل الآن.</p>
          <Button asChild size="sm" className="mt-2 coarse:min-h-11">
            <Link to="/pricing">رقِّ اشتراكك</Link>
          </Button>
        </>
      ) : (
        <>
          <p>{failure.text}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2 coarse:min-h-11" onClick={onRetry}>
            <RotateCcw />
            أعد المحاولة
          </Button>
        </>
      )}
    </div>
  );
}
