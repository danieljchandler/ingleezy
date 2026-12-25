import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

import { useAzurePronunciation, scoreBand } from "@/hooks/useAzurePronunciation";
import { AppShell } from "@/components/layout/AppShell";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { PageCorner } from "@/components/shell/PageCorner";
import { SessionFrame } from "@/components/session/SessionFrame";
import { PronunciationResultCard } from "@/components/pronunciation/PronunciationResultCard";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Mic, MicOff, Play, RotateCcw, Loader2, Volume2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { LoadError } from "@/components/discover/LoadError";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { arabicMessage } from "@/lib/arabicMessage";
import { InfoHint } from "@/components/InfoHint";
import { PAGE_HINTS } from "@/lib/pageHints";
import { sayLine, stopSaying } from "@/lib/lessonVoice";
import starterWords from "@/data/starterPronunciation.json";
import { arCount } from "@/lib/strings";
import { ShadowPlayer } from "@/components/pronunciation/ShadowPlayer";
import { useShadowQueue } from "@/hooks/useShadowQueue";
import { useDialect } from "@/contexts/DialectContext";
import { ChevronBack, ChevronOpen, IconNext } from "@/components/shared/DirectionalIcon";

const MAX_DURATION_MS = 5000;
/** Safari records only MP4, the others only WebM. Either is turned into WAV before scoring. */
const RECORDING_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

interface VocabWord {
  id: string;
  word_arabic: string;
  word_english: string;
  word_audio_url?: string | null;
  sentence_text?: string | null;
  sentence_english?: string | null;
}

const PronunciationPractice = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { assess, result, isLoading, error, reset } = useAzurePronunciation();
  const { activeDialect } = useDialect();
  // The studied language is English; the learner's dialect only buckets the
  // recorded errors. (Word/sentence modes assess English — shadow mode still
  // echoes native Arabic clips and scores through the Munsit path.)
  const assessLocale = "en-US";

  const [words, setWords] = useState<VocabWord[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [mode, setMode] = useState<"word" | "sentence" | "shadow">("word");
  const [sessionScores, setSessionScores] = useState<number[]>([]);
  const [wordsLoading, setWordsLoading] = useState(true);
  const [wordsFailed, setWordsFailed] = useState(false);
  const [micProblem, setMicProblem] = useState<string | null>(null);
  const [showMeaning, setShowMeaning] = useState(false);

  // The learner's last take, to play back beside the model.
  const [takeUrl, setTakeUrl] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const playerRef = useRef<HTMLAudioElement | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const goneRef = useRef(false);

  // Leaving mid-take lets the microphone go and scores nothing.
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
      clearTimeout(timerRef.current);
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    };
  }, []);

  const userId = user?.id;
  const fetchWords = useCallback(async () => {
    if (!userId) return;
    setWordsLoading(true);
    const { data, error } = await supabase
      .from("user_vocabulary")
      .select("id, word_arabic, word_english, word_audio_url, sentence_text, sentence_english")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) console.error(error);
    // Nothing saved yet: words with the sounds Arabic does not have.
    else setWords(data?.length ? data : starterWords);
    setWordsFailed(!!error);
    setWordsLoading(false);
  }, [userId]);

  useEffect(() => {
    void fetchWords();
  }, [fetchWords]);

  const currentWord = words[currentIndex];
  // The ENGLISH side is what the learner pronounces now; the Arabic is its
  // meaning, behind the reveal.
  const referenceText =
    mode === "sentence" && currentWord?.sentence_english
      ? currentWord.sentence_english
      : currentWord?.word_english || "";

  const stopRecording = useCallback(() => {
    recorderRef.current?.stop();
    clearTimeout(timerRef.current);
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    // The model's voice must not end up in the take.
    stopSaying();
    playerRef.current?.pause();
    reset();
    setMicProblem(null);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Left the page while the permission prompt was up: let the microphone go.
      if (goneRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mimeType = RECORDING_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (goneRef.current) return;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType });
        if (blob.size > 0) {
          setTakeUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(blob);
          });
          const res = await assess(blob, referenceText, assessLocale, activeDialect);
          if (res) {
            setSessionScores((prev) => [...prev, res.overall]);
          }
        }
      };

      recorder.start();
      setIsRecording(true);

      timerRef.current = setTimeout(() => {
        if (recorder.state === "recording") {
          recorder.stop();
          setIsRecording(false);
        }
      }, MAX_DURATION_MS);
    } catch (err) {
      console.error(err);
      setMicProblem(
        err instanceof Error && err.name === "NotAllowedError"
          ? "الميكروفون مغلق. اسمح به من إعدادات المتصفح ثم حاول."
          : "لم نستطع فتح الميكروفون. تأكّد أنه موصول وغير مستعمل.",
      );
    }
  }, [referenceText, assess, reset, assessLocale, activeDialect]);

  const play = (url: string) => {
    stopSaying();
    playerRef.current?.pause();
    const audio = new Audio(url);
    playerRef.current = audio;
    audio.play().catch(() => {
      /* a blocked or failed play just stays silent */
    });
  };

  const playModel = async () => {
    playerRef.current?.pause();
    setModelLoading(true);
    try {
      await sayLine(referenceText);
    } catch (err) {
      console.warn("Model pronunciation unavailable:", err);
      toast.error("لا يوجد صوت إنجليزي على هذا الجهاز");
    } finally {
      setModelLoading(false);
    }
  };

  // Stop playback when leaving the page. The ref is read at unmount on
  // purpose: the player playing then is the one to stop, not the one (if any)
  // that existed when this effect ran.
  useEffect(
    () => () => {
      playerRef.current?.pause();
      stopSaying();
    },
    [],
  );
  useEffect(
    () => () => {
      if (takeUrl) URL.revokeObjectURL(takeUrl);
    },
    [takeUrl],
  );

  // A take belongs to the word it was a take of.
  const startOver = () => {
    reset();
    setTakeUrl(null);
  };

  const goToNext = () => {
    startOver();
    setCurrentIndex((prev) => Math.min(prev + 1, words.length - 1));
  };

  const goToPrev = () => {
    startOver();
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
  };

  const sessionAverage =
    sessionScores.length > 0 ? Math.round(sessionScores.reduce((a, b) => a + b, 0) / sessionScores.length) : 0;

  const band = result ? scoreBand(result.overall) : null;

  if (authLoading) {
    return (
      <AppShell>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  const header = (
    <>
      <PageCorner />
      <PageHeader section="نطق" title="تدريب النطق" word="Say it" hint={PAGE_HINTS["pronunciation"]} />
    </>
  );

  if (!user) {
    return (
      <AppShell>
        {header}
        <EmptyState
          title="سجّل الدخول للتدرب على نطقك بالإنجليزية"
          body="تسمع الكلمة وتسجّل صوتك، ثم تقارن بينهما."
          action={<Button onClick={() => navigate("/auth")}>تسجيل الدخول</Button>}
        />
      </AppShell>
    );
  }

  if (wordsLoading) {
    return (
      <AppShell>
        {header}
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">جارٍ التحميل…</span>
        </div>
      </AppShell>
    );
  }

  if (wordsFailed) {
    return (
      <AppShell>
        {header}
        <LoadError title="تعذّر تحميل كلماتك" onRetry={() => void fetchWords()} />
      </AppShell>
    );
  }

  const switchMode = (next: typeof mode) => {
    setMode(next);
    startOver();
  };

  const recordControl = (
    <div className="flex flex-col items-center gap-2.5">
      <button
        type="button"
        onClick={isRecording ? stopRecording : startRecording}
        aria-label={isRecording ? "أوقف التسجيل" : "سجّل نطقك"}
        className={cn(
          "grid h-24 w-24 place-items-center rounded-full bg-accent text-accent-foreground transition-transform active:scale-95",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          isRecording && "motion-safe:animate-pulse",
        )}
      >
        {isRecording ? <MicOff className="h-9 w-9" /> : <Mic className="h-9 w-9" />}
      </button>
      <p className="text-sm text-muted-foreground">{isRecording ? "المس لإيقاف التسجيل" : "المس لتسجيل نطقك"}</p>
    </div>
  );

  // The bottom slot: the mic until there is a score, then what to do next.
  const action =
    mode === "shadow" ? undefined : isLoading ? (
      <LoadingPanel task="pronunciation" variant="inline" size="sm" />
    ) : result ? (
      <div className="mx-auto flex w-full max-w-md gap-2">
        <Button variant="outline" size="lg" className="flex-1 gap-1.5" onClick={reset}>
          <RotateCcw className="h-4 w-4" />
          حاول من جديد
        </Button>
        {currentIndex < words.length - 1 && (
          <Button size="lg" className="flex-1 gap-1.5" onClick={goToNext}>
            الكلمة التالية
            <IconNext className="h-4 w-4" />
          </Button>
        )}
      </div>
    ) : (
      recordControl
    );

  return (
    <AppShell compact>
      <SessionFrame
        onExit={() => navigate("/skills/speak")}
        position={currentIndex + 1}
        total={mode === "shadow" ? 0 : words.length}
        trailing={
          mode !== "shadow" && (
            <span className="text-sm text-muted-foreground">
              كلمة {currentIndex + 1} من {words.length}
            </span>
          )
        }
        meta={
          sessionScores.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span>متوسط الجلسة:</span>
              <span className={cn("font-bold", scoreBand(sessionAverage).color)}>{sessionAverage}</span>
              <span>·</span>
              <span>
                {arCount(sessionScores.length, {
                  one: "محاولة واحدة",
                  two: "محاولتين",
                  few: "محاولات",
                  many: "محاولة",
                })}
              </span>
            </span>
          )
        }
        action={action}
      >
        <div className="mx-auto w-full max-w-md space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="inline-flex items-center gap-2 text-[22px] font-bold leading-8">
              تمرين النطق <InfoHint {...PAGE_HINTS["pronunciation"]} size="md" />
            </h1>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <Switch checked={showMeaning} onCheckedChange={setShowMeaning} />
              المعنى
            </label>
          </div>

          {/* What to practise: one word, its saved sentence, or native clips. */}
          <div className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
            {(
              [
                { key: "word", label: "كلمة", disabled: false },
                { key: "sentence", label: "جملة", disabled: !currentWord?.sentence_english },
                { key: "shadow", label: "محاكاة", disabled: false },
              ] as const
            ).map(({ key, label, disabled }) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                disabled={disabled}
                onClick={() => switchMode(key)}
                className={cn(
                  "flex h-11 items-center justify-center rounded-full text-[15px] font-semibold transition-colors disabled:opacity-40",
                  mode === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "shadow" ? (
            <ShadowMode showEnglish={showMeaning} onScore={(s) => setSessionScores((prev) => [...prev, s])} />
          ) : (
            <>
              {/* The English to say, big; its meaning behind the switch. */}
              <section aria-label="قل هذا" className="rounded-[28px] bg-card px-6 py-10 text-center">
                <p
                  dir="ltr"
                  lang="en"
                  data-no-translate
                  className={cn(
                    "break-words font-english font-bold",
                    mode === "sentence" ? "text-[28px] leading-10" : "text-[44px] leading-[52px]",
                  )}
                >
                  {referenceText}
                </p>
                {showMeaning && (
                  <p
                    dir="rtl"
                    data-no-translate
                    className="mt-3 text-lg text-muted-foreground animate-in fade-in duration-200"
                  >
                    {mode === "sentence" && currentWord?.sentence_text
                      ? currentWord.sentence_text
                      : currentWord?.word_arabic}
                  </p>
                )}
              </section>

              {/* Hear it, say it, hear yourself: this much needs no scoring. */}
              {!result && (
                <div className="flex gap-2">
                  <Button variant="outline" className="h-12 flex-1 gap-1.5" onClick={() => void playModel()} disabled={isRecording || modelLoading}>
                    {modelLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
                    اسمع النطق
                  </Button>
                  {takeUrl && (
                    <Button variant="outline" className="h-12 flex-1 gap-1.5" onClick={() => play(takeUrl)} disabled={isRecording}>
                      <Play className="h-4 w-4" aria-hidden />
                      اسمع تسجيلك
                    </Button>
                  )}
                </div>
              )}

              {(error || micProblem) && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border-2 border-destructive px-4 py-3 text-[15px] leading-7"
                >
                  <span>{micProblem ?? arabicMessage(error, "لم نستطع تقييم التسجيل. قارنه أنت: اسمع النطق ثم اسمع تسجيلك.")}</span>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setMicProblem(null);
                      reset();
                    }}
                  >
                    أعد المحاولة
                  </Button>
                </div>
              )}

              {result && (
                <PronunciationResultCard
                  result={result}
                  referenceText={referenceText}
                  onPlayModel={playModel}
                  modelLoading={modelLoading}
                  onPlayTake={takeUrl ? () => play(takeUrl) : undefined}
                />
              )}

              {!result && (
                <div className="flex justify-between">
                  <Button variant="ghost" onClick={goToPrev} disabled={currentIndex === 0}>
                    <ChevronBack className="me-1 h-4 w-4" />
                    السابق
                  </Button>
                  <Button variant="ghost" onClick={goToNext} disabled={currentIndex === words.length - 1}>
                    التالي
                    <ChevronOpen className="ms-1 h-4 w-4" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </SessionFrame>
    </AppShell>
  );
};

interface ShadowModeProps {
  showEnglish: boolean;
  onScore: (overall: number) => void;
}

const ShadowMode = ({ showEnglish, onScore }: ShadowModeProps) => {
  const navigate = useNavigate();
  const { clips, loading, error, refresh } = useShadowQueue(20);
  const [threshold, setThreshold] = useState(75);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [index, setIndex] = useState(0);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return <LoadError title="تعذّر تحميل المقاطع" onRetry={refresh} />;
  }

  if (clips.length === 0) {
    return (
      <EmptyState
        title="لا توجد مقاطع أصلية بعد"
        body="تشغّل المحاكاة مقاطع بأصوات متحدثين أصليين. تصفح الفيديوهات لبناء قائمة."
        action={<Button onClick={() => navigate("/discover")}>تصفح الفيديوهات</Button>}
      />
    );
  }

  if (index >= clips.length) {
    return (
      <section className="rounded-[28px] bg-primary p-6 text-primary-foreground">
        <h2 className="text-lg font-semibold leading-8">انتهت الجلسة</h2>
        <p className="text-[15px] leading-7 text-primary-foreground/80">
          قلّدت {arCount(clips.length, { one: "مقطعاً واحداً", two: "مقطعين", few: "مقاطع", many: "مقطعاً" })}
        </p>
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => {
            setIndex(0);
            refresh();
          }}
        >
          جلسة جديدة
        </Button>
      </section>
    );
  }

  const clip = clips[index];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          مقطع {index + 1} من {clips.length}
        </span>
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <span className="text-muted-foreground">تقدّم تلقائي</span>
          <Switch checked={autoAdvance} onCheckedChange={setAutoAdvance} />
        </label>
      </div>
      <Progress value={(index / clips.length) * 100} className="h-2" />
      <ShadowPlayer
        key={clip.id}
        clip={clip}
        threshold={threshold}
        autoAdvance={autoAdvance}
        showEnglish={showEnglish}
        onResult={onScore}
        onNext={() => setIndex((i) => i + 1)}
      />
      <p className="text-center text-[13px] leading-5 text-muted-foreground">
        نصيحة: السماعات تحسّن التقييم، لأنها تمنع صوت المقطع من الوصول إلى الميكروفون.
      </p>
    </div>
  );
};

export default PronunciationPractice;
