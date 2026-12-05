import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Loader2, Mic, MicOff, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuizTakeResult } from "@/components/review/QuizTakeResult";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { supabase } from "@/integrations/supabase/client";
import { englishSimilarity, type SpeechOutcome } from "@/lib/quizGrading";
import { cn } from "@/lib/utils";

export interface QuizSpeechResult extends SpeechOutcome {
  recognized: string | null;
}

interface QuizSpeakCardProps {
  format: "speak" | "speak-sentence";
  id: string;
  arabic: string;
  english: string;
  transliteration?: string | null;
  imageUrl?: string | null;
  sentence?: { english: string; arabic?: string | null } | null;
  onResult: (result: QuizSpeechResult) => void;
  onUnavailable: () => void;
  onRetry?: () => void;
}

const WORD_TAKE_MS = 5000;
const LINE_TAKE_MS = 12000;

/**
 * Speaking quiz step (`speak` and `speak-sentence`):
 * displays the Arabic meaning (or picture), records the learner speaking English,
 * transcribes via `deepgram-transcribe` (`language="en"`), and scores similarity.
 */
export const QuizSpeakCard = ({
  format,
  id,
  arabic,
  english,
  transliteration,
  imageUrl,
  sentence,
  onResult,
  onUnavailable,
  onRetry,
}: QuizSpeakCardProps) => {
  const target = format === "speak-sentence" && sentence?.english ? sentence.english : english;
  const maxDurationMs = target.trim().split(/\s+/).length > 1 ? LINE_TAKE_MS : WORD_TAKE_MS;

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noSpeech, setNoSpeech] = useState(false);
  const [take, setTake] = useState<{ score: number; recognized: string | null } | null>(null);
  const [meaningOpen, setMeaningOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const hintUsedRef = useRef(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelledRef = useRef(false);

  const pictureOnly = format === "speak" && !!imageUrl;

  const { ttsUrl, isLoading: ttsLoading } = useAzureTTS({
    text: target,
    skip: !take,
    voice: "en-US-JennyNeural",
  });
  const { play } = useAudioPlayer();

  const stopStream = useCallback(() => {
    clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    setTake(null);
    setError(null);
    setNoSpeech(false);
    setMeaningOpen(false);
    setContextOpen(false);
    setIsRecording(false);
    setIsTranscribing(false);
    hintUsedRef.current = false;
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current) {
        recorderRef.current.onstop = null;
        if (recorderRef.current.state !== "inactive") {
          recorderRef.current.stop();
        }
        recorderRef.current = null;
      }
      stopStream();
    };
  }, [id, stopStream]);

  const transcribeTake = useCallback(
    async (blob: Blob) => {
      if (cancelledRef.current) return;
      setIsTranscribing(true);
      setError(null);
      setNoSpeech(false);
      try {
        const formData = new FormData();
        formData.append("audio", blob, "recording.webm");
        formData.append("language", "en");
        const { data, error: invokeError } = await supabase.functions.invoke("deepgram-transcribe", {
          body: formData,
        });
        if (cancelledRef.current) return;
        if (invokeError) throw invokeError;

        const recognized = (data as { text?: string } | null)?.text?.trim() || null;
        if (!recognized) {
          setNoSpeech(true);
        }
        const similarity = recognized ? englishSimilarity(recognized, target) : null;
        const score = similarity != null ? Math.round(similarity * 100) : 0;
        setTake({ score, recognized });
        onResult({
          kind: "speech",
          score,
          similarity,
          recognized,
          hintUsed: hintUsedRef.current,
        });
      } catch (err) {
        if (cancelledRef.current) return;
        setError((err as { message?: string } | null)?.message ?? "تعذّر تحليل التسجيل الصوتي.");
      } finally {
        if (!cancelledRef.current) setIsTranscribing(false);
      }
    },
    [target, onResult],
  );

  const stopRecording = useCallback(() => {
    clearTimeout(timerRef.current);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    setError(null);
    setNoSpeech(false);
    setTake(null);
    chunksRef.current = [];
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        onUnavailable();
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelledRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopStream();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        void transcribeTake(blob);
      };

      recorder.start();
      setIsRecording(true);
      timerRef.current = setTimeout(() => stopRecording(), maxDurationMs);
    } catch {
      stopStream();
      setError("تعذّر الوصول إلى الميكروفون.");
    }
  }, [maxDurationMs, onUnavailable, stopRecording, stopStream, transcribeTake]);

  const title = format === "speak-sentence" ? "انطق الجملة بالإنجليزية" : "انطق الكلمة بالإنجليزية";

  return (
    <div className="rounded-2xl bg-card border border-border p-8 text-center">
      <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground mb-6">
        <Mic className="h-3.5 w-3.5" />
        {title}
      </div>

      {format === "speak-sentence" ? (
        <p className="text-2xl font-bold text-foreground mb-5 leading-relaxed">
          {sentence?.arabic || arabic}
        </p>
      ) : pictureOnly ? (
        <div className="mb-5">
          <div className="mx-auto max-w-[14rem] rounded-xl overflow-hidden bg-muted aspect-[4/3]">
            <img src={imageUrl!} alt="" className="w-full h-full object-cover" />
          </div>
          {meaningOpen || take ? (
            <p className="mt-3 text-lg font-semibold text-foreground">{arabic}</p>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 gap-1.5 text-muted-foreground"
              onClick={() => {
                hintUsedRef.current = true;
                setMeaningOpen(true);
              }}
            >
              <Eye className="h-4 w-4" />
              أظهر المعنى
            </Button>
          )}
        </div>
      ) : (
        <p className="text-3xl font-bold text-foreground mb-5">{arabic}</p>
      )}

      {sentence?.arabic && format === "speak" && (
        <div className="mb-5">
          {contextOpen ? (
            <p className="text-sm text-muted-foreground">{sentence.arabic}</p>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              onClick={() => {
                hintUsedRef.current = true;
                setContextOpen(true);
              }}
            >
              <Quote className="h-4 w-4" />
              أظهر تلميح السياق
            </Button>
          )}
        </div>
      )}

      {!take && (
        <div className="flex flex-col items-center gap-3 my-4">
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isTranscribing}
            aria-label={isRecording ? "أوقف التسجيل" : "ابدأ التسجيل"}
            className={cn(
              "h-20 w-20 rounded-full flex items-center justify-center border-2 transition-all",
              isRecording
                ? "border-destructive bg-destructive text-destructive-foreground animate-pulse"
                : "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20",
              isTranscribing && "opacity-60 cursor-wait",
            )}
          >
            {isTranscribing ? (
              <Loader2 className="h-8 w-8 animate-spin" />
            ) : isRecording ? (
              <MicOff className="h-8 w-8" />
            ) : (
              <Mic className="h-8 w-8" />
            )}
          </button>
          <p className="text-xs text-muted-foreground">
            {isTranscribing
              ? "جارٍ تحليل النطق..."
              : isRecording
                ? "انقر لإيقاف التسجيل"
                : "انقر وتحدّث بالإنجليزية"}
          </p>
        </div>
      )}

      {noSpeech && (
        <p className="text-sm text-amber-700 dark:text-amber-400 mt-2">
          لم نسمع صوتاً واضحاً — يمكنك المحاولة مجدداً.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive mt-2">
          {error}
        </p>
      )}

      {take && (
        <div className="mt-4">
          <QuizTakeResult
            score={take.score}
            recognizedText={take.recognized}
            target={target}
            transliteration={transliteration}
            targetAudio={{ url: ttsUrl, loading: ttsLoading, play }}
            onRetry={() => {
              setTake(null);
              setNoSpeech(false);
              setError(null);
              onRetry?.();
            }}
            ask={{ arabic, english: target }}
          />
        </div>
      )}

      {!take && (
        <div className="mt-4">
          <Button variant="ghost" size="sm" onClick={onUnavailable} className="text-xs text-muted-foreground">
            لا أستطيع التحدث الآن — قيّم بالبطاقة
          </Button>
        </div>
      )}
    </div>
  );
};
