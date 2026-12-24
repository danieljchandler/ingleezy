import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Eye, Loader2, Mic, MicOff, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeadWord } from "@/components/review/HeadWord";
import { CardPicture, ReviewCard } from "@/components/review/ReviewCard";
import { ReviewStage } from "@/components/review/ReviewStage";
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
  /** The other end of the card's top line: the quiz step. */
  detail?: ReactNode;
  /** The bottom bar: "continue", once answered. */
  action?: ReactNode;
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
  detail,
  action,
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

  const contextHint = sentence?.arabic && format === "speak" && (
    contextOpen ? (
      <p data-no-translate className="text-sm leading-6 text-muted-foreground">{sentence.arabic}</p>
    ) : (
      <Button
        variant="ghost"
        className="h-11 gap-1.5 text-muted-foreground"
        onClick={() => {
          hintUsedRef.current = true;
          setContextOpen(true);
        }}
      >
        <Quote className="h-4 w-4" />
        أظهر تلميح السياق
      </Button>
    )
  );

  return (
    <ReviewStage
      card={
        <ReviewCard
          label={format === "speak-sentence" ? "انطق الجملة بالإنجليزية" : "انطق الكلمة بالإنجليزية"}
          detail={detail}
        >
          {format === "speak-sentence" ? (
            <HeadWord as="p" size="md" text={sentence?.arabic || arabic} />
          ) : pictureOnly ? (
            <>
              <CardPicture src={imageUrl!} />
              {meaningOpen || take ? (
                <p data-no-translate className="text-lg font-semibold text-foreground">{arabic}</p>
              ) : (
                <Button
                  variant="ghost"
                  className="h-11 gap-1.5 text-muted-foreground"
                  onClick={() => {
                    hintUsedRef.current = true;
                    setMeaningOpen(true);
                  }}
                >
                  <Eye className="h-4 w-4" />
                  أظهر المعنى
                </Button>
              )}
            </>
          ) : (
            <HeadWord as="p" size={take ? "md" : "lg"} text={arabic} />
          )}
          {!take && contextHint}
        </ReviewCard>
      }
      tools={
        <div className="flex flex-col items-center gap-2 text-center">
          {!take && (
            <>
              <button
                type="button"
                onClick={isRecording ? stopRecording : startRecording}
                disabled={isTranscribing}
                aria-label={isRecording ? "أوقف التسجيل" : "ابدأ التسجيل"}
                className={cn(
                  "grid h-20 w-20 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isRecording
                    ? "animate-pulse bg-accent text-accent-foreground motion-reduce:animate-none"
                    : "bg-primary text-primary-foreground hover:bg-primary/90",
                  isTranscribing && "cursor-wait opacity-60",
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
              <p className="text-[13px] text-muted-foreground">
                {isTranscribing
                  ? "جارٍ تحليل النطق..."
                  : isRecording
                    ? "انقر لإيقاف التسجيل"
                    : "انقر وتحدّث بالإنجليزية"}
              </p>
            </>
          )}

          {noSpeech && (
            <p className="text-sm text-destructive">لم نسمع صوتاً واضحاً — يمكنك المحاولة مجدداً.</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {take ? (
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
          ) : (
            <Button variant="ghost" onClick={onUnavailable} className="h-11 text-[13px] text-muted-foreground">
              لا أستطيع التحدث الآن — قيّم بالبطاقة
            </Button>
          )}
        </div>
      }
      action={action}
    />
  );
};
