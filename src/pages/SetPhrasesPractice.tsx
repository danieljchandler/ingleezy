import { useEffect, useState, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { DeckLoading, DeckNotice } from "@/components/review/DeckNotice";
import { HeadWord } from "@/components/review/HeadWord";
import { quizOptionClass } from "@/components/review/quizOption";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { ReviewCard } from "@/components/review/ReviewCard";
import { ReviewStage } from "@/components/review/ReviewStage";
import { ReviewTool } from "@/components/review/ReviewTools";
import { SessionFrame } from "@/components/session/SessionFrame";
import { Button } from "@/components/ui/button";
import {
  useGenerateQuiz,
  useScoreVoice,
  useReviewPhrase,
  useSavePhrase,
  useLogQuizAttempt,
  type QuizItem,
} from "@/hooks/useSetPhrases";
import { describeInvokeFailure } from "@/lib/invokeError";
import { cn } from "@/lib/utils";
import { Loader2, Mic, MicOff, RotateCcw, Star, Volume2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  reviewMode?: boolean;
}

const SetPhrasesPractice = ({ reviewMode = false }: Props) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const occasionId = params.get("occasion") ?? undefined;

  const generate = useGenerateQuiz();
  const scoreVoice = useScoreVoice();
  const review = useReviewPhrase();
  const save = useSavePhrase();
  const logAttempt = useLogQuizAttempt();

  const [items, setItems] = useState<QuizItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [answered, setAnswered] = useState<{ correct: boolean; transcript?: string; similarity?: number; mode: "voice" | "choice" } | null>(null);
  const [recording, setRecording] = useState(false);
  const [showChoices, setShowChoices] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const load = () =>
    generate.mutate({ occasionId, length: 8 }, {
      onSuccess: (data) => {
        if (!data.length) toast.error("لا توجد عبارات، اطلب من المشرف إضافتها.");
        setItems(data);
      },
    });
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [occasionId]);

  const current = items[idx];

  const playAudio = (url?: string | null) => {
    if (!url) return;
    if (audioRef.current) audioRef.current.pause();
    const a = new Audio(url);
    audioRef.current = a;
    a.play().catch(() => {});
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      recorderRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const buf = await blob.arrayBuffer();
        const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
        scoreVoice.mutate(
          { audioBase64: b64, mimeType: blob.type, phraseId: current.phrase_id, target: current.question_type === "reply" ? "reply" : "phrase" },
          {
            onSuccess: (res) => {
              setAnswered({ correct: res.accepted, transcript: res.transcript, similarity: res.similarity, mode: "voice" });
              logAttempt.mutate({
                phrase_id: current.phrase_id,
                question_type: current.question_type,
                answer_mode: "voice",
                correct: res.accepted,
                asr_transcript: res.transcript,
                asr_similarity: res.similarity,
              });
              review.mutate({ phraseId: current.phrase_id, quality: res.quality });
              if (!res.accepted && current.expected_audio_url) playAudio(current.expected_audio_url);
            },
            onError: async (e) => {
              const failure = await describeInvokeFailure(e, undefined, "تعذّر تقييم الصوت");
              if (!failure.capped) toast.error(failure.message);
            },
          },
        );
      };
      mr.start();
      setRecording(true);
    } catch {
      toast.error("لم تسمح باستخدام الميكروفون");
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const pickChoice = (choice: { english: string; correct: boolean }) => {
    setAnswered({ correct: choice.correct, mode: "choice" });
    logAttempt.mutate({
      phrase_id: current.phrase_id,
      question_type: current.question_type,
      answer_mode: "choice",
      correct: choice.correct,
    });
    review.mutate({ phraseId: current.phrase_id, quality: choice.correct ? 4 : 1 });
    if (!choice.correct && current.expected_audio_url) playAudio(current.expected_audio_url);
  };

  const next = () => {
    setAnswered(null);
    setShowChoices(false);
    if (idx + 1 >= items.length) {
      toast.success("أنهيت الجلسة!");
      navigate("/set-phrases");
    } else {
      setIdx(idx + 1);
    }
  };

  const leave = () => navigate("/set-phrases");

  if (generate.isIdle || generate.isPending) return <DeckLoading label="جارٍ تحضير التمرين..." />;
  if (generate.isError) {
    // Not "no phrases": the learner may have plenty, this request just failed.
    return (
      <DeckNotice role="alert" word="Not loaded" title="تعذّر تحميل التمرين" body="لم يصل التمرين. عباراتك وتقدّمك كما هي.">
        <Button className="h-12 gap-2 px-6" onClick={load}>
          <RotateCcw className="h-4 w-4" aria-hidden />
          حاول مجدداً
        </Button>
        <Button variant="ghost" className="h-12 px-6" onClick={leave}>العودة إلى العبارات</Button>
      </DeckNotice>
    );
  }
  if (!current) {
    return (
      <DeckNotice word="Phrases" title="العبارات الجاهزة" body="لا توجد عبارات جاهزة بعد.">
        <Button className="h-12 px-6" onClick={leave}>العودة إلى العبارات</Button>
      </DeckNotice>
    );
  }

  const isReply = current.question_type === "reply";
  const promptAudio = isReply ? current.prompt.audio_url : null;

  return (
    <AppShell compact wide>
      <SessionFrame
        fill
        onExit={leave}
        position={idx + 1}
        total={items.length}
        meta={
          <>
            {`${idx + 1} / ${items.length}`}
            {current.occasion && <span data-no-translate> · {current.occasion.name}</span>}
          </>
        }
      >
        <ReviewStage
          card={
            <ReviewCard
              aria-label="السؤال"
              label={isReply ? "ردّ على هذا:" : "الموقف:"}
              detail={current.formality && <span data-no-translate>{current.formality}</span>}
              answer={
                answered && (
                  <>
                    <QuizVerdict correct={answered.correct}>{answered.correct ? "صحيح!" : "ليس تماماً"}</QuizVerdict>
                    <p className="text-[13px] text-muted-foreground">الجواب الصحيح:</p>
                    <HeadWord as="p" size="sm" text={current.expected_english} />
                    {current.expected_transliteration && (
                      <p data-no-translate className="text-sm text-muted-foreground">{current.expected_transliteration}</p>
                    )}
                    {current.expected_arabic && (
                      <p data-no-translate className="text-sm text-muted-foreground">{current.expected_arabic}</p>
                    )}
                    {answered.mode === "voice" && answered.transcript !== undefined && (
                      <div className="text-[13px] leading-5 text-muted-foreground">
                        {answered.transcript ? (
                          <p>قلت: <bdi className="font-english" data-no-translate>{answered.transcript}</bdi></p>
                        ) : (
                          <p>لم نسمع شيئاً</p>
                        )}
                        <p>{`التطابق: ${Math.round((answered.similarity ?? 0) * 100)}٪`}</p>
                      </div>
                    )}
                    {current.cultural_note && (
                      <p data-no-translate dir="auto" className="text-[13px] leading-5 text-muted-foreground">{current.cultural_note}</p>
                    )}
                  </>
                )
              }
            >
              {/* The situation arrives in the learner's dialect so the setup is
                  fully understood; the production is entirely in English. */}
              <HeadWord text={(isReply ? current.prompt.english : current.prompt.arabic) ?? ""} size={answered ? "sm" : "lg"} />
              {!isReply && !answered && <p className="text-[15px] text-muted-foreground">ماذا تقول بالإنجليزية؟</p>}
            </ReviewCard>
          }
          tools={
            answered ? (
              <div className="flex justify-around">
                {current.expected_audio_url && (
                  <ReviewTool icon={Volume2} label="اسمعها" onClick={() => playAudio(current.expected_audio_url)} />
                )}
                <ReviewTool
                  icon={Star}
                  label="احفظ"
                  onClick={() => save.mutate({ phraseId: current.phrase_id, source: answered.correct ? "reviewed" : "quiz_miss" })}
                />
              </div>
            ) : (
              <div className="space-y-2">
                {promptAudio && <ReviewTool icon={Volume2} label="اسمعها" className="w-full" onClick={() => playAudio(promptAudio)} />}
                {showChoices &&
                  current.choices.map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      dir="ltr"
                      onClick={() => pickChoice(c)}
                      className={cn(
                        quizOptionClass({ answered: false, isAnswer: c.correct, isPicked: false }),
                        "min-h-14 w-full px-4 py-3 text-start font-english text-lg font-semibold",
                      )}
                    >
                      {c.english}
                    </button>
                  ))}
                <Button variant="ghost" className="h-11 w-full" onClick={() => setShowChoices((s) => !s)}>
                  {showChoices ? "أخفِ الخيارات" : "أظهر الخيارات"}
                </Button>
              </div>
            )
          }
          action={
            answered ? (
              <Button className="h-16 w-full rounded-[22px] text-base" onClick={next}>التالي</Button>
            ) : (
              <Button
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onTouchStart={startRecording}
                onTouchEnd={stopRecording}
                disabled={scoreVoice.isPending}
                className="h-16 w-full gap-2 rounded-[22px] text-base"
                variant={recording ? "destructive" : "default"}
              >
                {scoreVoice.isPending ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-label="جارٍ التقييم" />
                ) : recording ? (
                  <><MicOff className="h-5 w-5" aria-hidden /> ارفع إصبعك للإرسال</>
                ) : (
                  <><Mic className="h-5 w-5" aria-hidden /> اضغط مطوّلاً وتحدّث</>
                )}
              </Button>
            )
          }
        />
      </SessionFrame>
    </AppShell>
  );
};

export default SetPhrasesPractice;
