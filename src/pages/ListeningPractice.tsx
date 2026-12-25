import { useState, useRef, useCallback, useEffect } from "react";
import { ArabicKeyboardHint } from "@/components/shared/ArabicKeyboardHint";
import { Check, Loader2, Play, Volume2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BandTile } from "@/components/caption";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { SessionFrame } from "@/components/session/SessionFrame";
import { ListenButton } from "@/components/shared/ListenButton";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDialect } from "@/contexts/DialectContext";
import { useAllWords } from "@/hooks/useAllWords";
import { useAuth } from "@/hooks/useAuth";
import { useAddXP } from "@/hooks/useGamification";
import { useUserLevel } from "@/hooks/useUserLevel";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { markDictation, type MarkedDictation } from "@/lib/dictation";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";

type ListeningExercise = Database['public']['Tables']['listening_exercises']['Row'];

type Mode = "dictation" | "comprehension" | "speed";

interface Question {
  type: Mode;
  audioText: string;
  audioTextTransliteration?: string;
  audioTextEnglish: string;
  options?: { text: string; textArabic: string; correct: boolean }[];
  hint?: string;
}

const SESSION_KEY = "session_listening_practice";

const SPEED_RATES = [
  { value: 0.7, label: "0.7x", xp: 5 },
  { value: 1.0, label: "1x", xp: 10 },
  { value: 1.25, label: "1.25x", xp: 15 },
  { value: 1.5, label: "1.5x", xp: 20 },
];

const ListeningPractice = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const { difficulty: userDifficulty } = useUserLevel();
  const { data: allWords } = useAllWords();
  const addXP = useAddXP();

  // Restore persisted session
  const [savedSession] = useState<{ mode: Mode; questions: Question[]; currentIndex: number; speedRate: number; score: number; totalAnswered: number } | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (Date.now() - entry.savedAt > 4 * 60 * 60 * 1000) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return entry.data;
    } catch { return null; }
  });

  const [mode, setMode] = useState<Mode | null>(savedSession?.mode ?? null);
  const [questions, setQuestions] = useState<Question[]>(savedSession?.questions ?? []);
  const [currentIndex, setCurrentIndex] = useState(savedSession?.currentIndex ?? 0);
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState("");
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [marked, setMarked] = useState<MarkedDictation | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  /** Sentences to hear again at the end. */
  const [missed, setMissed] = useState<Question[]>([]);
  const [speedRate, setSpeedRate] = useState(savedSession?.speedRate ?? 1.0);
  const [score, setScore] = useState(savedSession?.score ?? 0);
  const [totalAnswered, setTotalAnswered] = useState(savedSession?.totalAnswered ?? 0);
  const [audio, setAudio] = useState<"idle" | "loading" | "playing" | "failed">("idle");
  const [showMeaning, setShowMeaning] = useState(false);

  // Persist session state
  useEffect(() => {
    if (questions.length === 0) return;
    try {
      if (finished) {
        localStorage.removeItem(SESSION_KEY);
        return;
      }
      const entry = {
        data: { mode, questions, currentIndex, speedRate, score, totalAnswered },
        savedAt: Date.now(),
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(entry));
    } catch { /* persist is best-effort — no action needed on failure */ }
  }, [mode, questions, currentIndex, speedRate, score, totalAnswered, finished]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Each sentence is fetched once: replaying is most of the exercise. */
  const audioUrls = useRef(new Map<string, string>());
  useEffect(() => () => audioRef.current?.pause(), []);

  const currentQuestion = questions[currentIndex];

  const clearAnswer = () => {
    audioRef.current?.pause();
    setAudio("idle");
    setShowResult(false);
    setMarked(null);
    setPicked(null);
    setAnswer("");
  };

  const startSession = async (selectedMode: Mode) => {
    setMode(selectedMode);
    setLoading(true);
    setCurrentIndex(0);
    setScore(0);
    setTotalAnswered(0);
    clearAnswer();
    setFinished(false);
    setMissed([]);

    try {
      // Try pre-approved content first
      const { data: approved } = await supabase
        .from("listening_exercises")
        .select("*")
        .eq("status", "published")
        .eq("mode", selectedMode)
        .limit(10);

      if (approved && approved.length >= 3) {
        const shuffled = (approved as ListeningExercise[]).sort(() => Math.random() - 0.5).slice(0, 5);
        setQuestions(shuffled.map((ex) => ({
          type: selectedMode,
          audioText: ex.audio_text,
          audioTextEnglish: ex.audio_text_english,
          options: ex.questions as Question['options'],
          hint: ex.hint ?? undefined,
        })));
        return;
      }

      // Fallback to live AI generation
      const wordsToUse = allWords?.slice(0, 30) || [];
      
      const { data, error } = await supabase.functions.invoke("listening-quiz", {
        body: {
          mode: selectedMode,
          words: wordsToUse.map((w) => ({
            word_arabic: w.word_arabic,
            word_english: w.word_english,
          })),
          count: 5,
          dialect: activeDialect,
          difficulty: userDifficulty,
        },
      });

      if (error) throw error;

      if (data.questions && data.questions.length > 0) {
        setQuestions(data.questions);
      } else {
        throw new Error("No questions generated");
      }
    } catch (e) {
      console.error("Failed to load questions:", e);
      toast.error("تعذّر تحميل الأسئلة. حاول من جديد.");
      setMode(null);
    } finally {
      setLoading(false);
    }
  };

  const playAudio = useCallback(async () => {
    if (!currentQuestion || audio === "loading") return;
    const text = currentQuestion.audioText;
    audioRef.current?.pause();
    setAudio("loading");
    try {
      let url = audioUrls.current.get(text);
      if (!url) {
        // The function counts each call against the learner, so it needs their
        // session: the publishable key alone is turned away.
        const { data } = await supabase.auth.getSession();
        const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/azure-tts`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: key,
            Authorization: `Bearer ${data.session?.access_token ?? key}`,
          },
          body: JSON.stringify({ text, voice: "en-US-JennyNeural" }),
        });
        if (!response.ok) throw new Error(`Azure TTS error: ${response.status}`);
        url = URL.createObjectURL(await response.blob());
        audioUrls.current.set(text, url);
      }
      const player = new Audio(url);
      player.playbackRate = speedRate;
      player.onended = () => setAudio("idle");
      player.onpause = () => setAudio((s) => (s === "playing" ? "idle" : s));
      player.onerror = () => setAudio("failed");
      audioRef.current = player;
      await player.play();
      setAudio("playing");
    } catch (e) {
      console.warn("Audio playback failed:", e);
      setAudio("failed");
    }
  }, [currentQuestion, speedRate, audio]);

  /** Right or wrong, the answer is counted once and a miss is kept for the end. */
  const settle = (correct: boolean, xp: number) => {
    setIsCorrect(correct);
    setShowResult(true);
    setTotalAnswered((prev) => prev + 1);
    if (!correct) {
      setMissed((list) => [...list, currentQuestion]);
      return;
    }
    setScore((prev) => prev + 1);
    if (isAuthenticated) addXP.mutate({ amount: xp, reason: "listening" });
  };

  const checkDictationAnswer = () => {
    if (!currentQuestion || showResult || !answer.trim()) return;
    const result = markDictation(currentQuestion.audioText, answer);
    setMarked(result);
    settle(result.correct, mode === "speed" ? SPEED_RATES.find((r) => r.value === speedRate)?.xp || 10 : 10);
  };

  const checkComprehensionAnswer = (optionIndex: number) => {
    const option = currentQuestion?.options?.[optionIndex];
    if (!option || showResult) return;
    setPicked(optionIndex);
    settle(option.correct, 10);
  };

  const nextQuestion = () => {
    clearAnswer();
    if (currentIndex < questions.length - 1) setCurrentIndex((prev) => prev + 1);
    else setFinished(true);
  };

  const resetSession = () => {
    clearAnswer();
    setMode(null);
    setQuestions([]);
    setCurrentIndex(0);
    setScore(0);
    setTotalAnswered(0);
    setFinished(false);
    localStorage.removeItem(SESSION_KEY);
  };

  if (!mode) {
    return (
      <AppShell wide>
        <PageCorner />
        <PageHeader section="استماع" title="تدريب الاستماع" word="Listen" hint={PAGE_HINTS["listening-practice"]} />
        <div className="grid gap-3 lg:grid-cols-3">
          <BandTile
            title="الإملاء"
            subtitle="استمع واكتب ما تسمعه"
            word="Write"
            tone="red"
            onClick={() => startSession("dictation")}
          />
          <BandTile
            title="الفهم"
            subtitle="أجب عن أسئلة حول ما تسمعه"
            word="Meaning"
            tone="graphite"
            onClick={() => startSession("comprehension")}
          />
          <BandTile
            title="تمرين السرعة"
            subtitle="الجمل نفسها بسرعة تختارها"
            word="Faster"
            tone="light"
            onClick={() => startSession("speed")}
          />
        </div>
      </AppShell>
    );
  }

  if (loading || !currentQuestion) {
    return (
      <AppShell>
        <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <p className="text-[15px] text-muted-foreground">نجهّز الجمل…</p>
        </div>
      </AppShell>
    );
  }

  if (finished) {
    return (
      <AppShell>
        <PageCorner />
        <PageHeader section="استماع" title="انتهت الجلسة" word="Done" />
        <p className="rounded-[28px] bg-accent p-6 text-accent-foreground">
          <span dir="ltr" className="block text-start font-display text-6xl font-bold leading-tight tabular-nums">
            {score}/{questions.length}
          </span>
          <span className="text-[15px] leading-7">
            {score === questions.length ? "سمعت كل شيء." : "اسمع ما فاتك مرة أخرى، ثم أعد الجلسة."}
          </span>
        </p>
        {missed.length > 0 && (
          <section aria-labelledby="missed-lines" className="mt-8">
            <h2 id="missed-lines" className="text-subtitle font-semibold">
              ما فاتك
            </h2>
            <ul className="mt-2 border-t border-border">
              {missed.map((question, i) => (
                <li key={i} className="border-b border-border py-4">
                  <p dir="ltr" lang="en" className="font-english text-lg leading-8">
                    {question.audioText}
                  </p>
                  <p data-no-translate className="text-[15px] leading-7 text-muted-foreground">
                    {question.audioTextEnglish}
                  </p>
                  <ListenButton text={question.audioText} size="sm" className="mt-2 h-11" />
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button size="lg" onClick={() => startSession(mode)}>
            جلسة أخرى
          </Button>
          <Button size="lg" variant="outline" onClick={resetSession}>
            غيّر التمرين
          </Button>
          <Button size="lg" variant="ghost" onClick={() => navigate("/")}>
            تم
          </Button>
        </div>
      </AppShell>
    );
  }

  const typing = mode === "dictation" || mode === "speed";

  return (
    <AppShell compact>
      <SessionFrame
        onExit={resetSession}
        position={currentIndex + (showResult ? 1 : 0)}
        total={questions.length}
        meta={`${currentIndex + 1} من ${questions.length}`}
        trailing={
          <Button
            variant="ghost"
            size="sm"
            className="h-11"
            aria-pressed={showMeaning}
            onClick={() => setShowMeaning((v) => !v)}
          >
            {showMeaning ? "أخفِ المعنى" : "أظهر المعنى"}
          </Button>
        }
        action={
          showResult ? (
            <Button size="lg" className="w-full" onClick={nextQuestion}>
              {currentIndex < questions.length - 1 ? "التالي" : "إنهاء"}
            </Button>
          ) : typing ? (
            <Button size="lg" className="w-full" disabled={!answer.trim()} onClick={checkDictationAnswer}>
              تحقق من الإجابة
            </Button>
          ) : null
        }
      >
        <div className="mx-auto w-full max-w-xl space-y-6">
          {mode === "speed" && (
            <div>
              <div className="flex items-center justify-between text-[15px] leading-7">
                <span id="rate-label">سرعة التشغيل</span>
                <span className="font-semibold tabular-nums" dir="ltr">
                  +{SPEED_RATES.find((r) => r.value === speedRate)?.xp} XP
                </span>
              </div>
              <div role="group" aria-labelledby="rate-label" dir="ltr" className="mt-2 grid grid-cols-4 gap-2">
                {SPEED_RATES.map((rate) => (
                  <button
                    key={rate.value}
                    type="button"
                    aria-pressed={speedRate === rate.value}
                    onClick={() => setSpeedRate(rate.value)}
                    className={cn(
                      "min-h-11 rounded-2xl text-[15px] font-semibold tabular-nums transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      speedRate === rate.value ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {rate.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="text-center">
            <h1 className="text-title font-semibold">
              {mode === "dictation"
                ? "استمع واكتب الجملة الإنجليزية"
                : mode === "comprehension"
                  ? "استمع واختر المعنى"
                  : "استمع بسرعة أعلى واكتب ما تسمعه"}
            </h1>
            <button
              type="button"
              onClick={() => void playAudio()}
              disabled={audio === "loading"}
              aria-label="شغّل الجملة"
              className="mx-auto mt-5 flex h-24 w-24 items-center justify-center rounded-full bg-accent text-accent-foreground transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {audio === "loading" ? (
                <Loader2 className="h-9 w-9 animate-spin" aria-hidden />
              ) : audio === "playing" ? (
                <Volume2 className="h-9 w-9" aria-hidden />
              ) : (
                <Play className="h-9 w-9" aria-hidden />
              )}
            </button>
            {audio === "failed" && (
              <p role="alert" className="mt-3 text-[15px] leading-7">
                تعذّر تشغيل الصوت. اضغط الزر لتحاول مرة أخرى.
              </p>
            )}
          </div>

          {typing && !showResult && (
            <div>
              <Input
                dir="ltr"
                lang="en"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && checkDictationAnswer()}
                placeholder="اكتب ما سمعته بالإنجليزية…"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-16 text-center font-english text-xl"
              />
              <ArabicKeyboardHint value={answer} onFix={setAnswer} />
              {currentQuestion.hint && (
                <p className="mt-2 text-center text-[15px] leading-7 text-muted-foreground">
                  {`تبدأ الجملة هكذا: ${currentQuestion.hint}`}
                </p>
              )}
            </div>
          )}

          {!typing && currentQuestion.options && (
            <div className="grid gap-2">
              {currentQuestion.options.map((option, i) => {
                const right = showResult && option.correct;
                const wrong = i === picked && !option.correct;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => checkComprehensionAnswer(i)}
                    disabled={showResult}
                    aria-pressed={i === picked}
                    className={cn(
                      "flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border-2 border-border bg-card px-4 py-2 text-start text-lg leading-8",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      !showResult && "transition-colors hover:border-foreground/40",
                      right && "border-success",
                      wrong && "border-destructive",
                      showResult && !right && !wrong && "text-muted-foreground",
                    )}
                  >
                    <span>
                      <span data-no-translate className="block">{option.text}</span>
                      {showMeaning && option.textArabic && (
                        <span data-no-translate dir="auto" className="block text-[13px] leading-5 text-muted-foreground">
                          {option.textArabic}
                        </span>
                      )}
                    </span>
                    {right && <Check className="h-5 w-5 shrink-0 text-success-ink" aria-hidden />}
                    {wrong && <X className="h-5 w-5 shrink-0 text-destructive" aria-hidden />}
                  </button>
                );
              })}
            </div>
          )}

          <div role="status">
            {showResult && (
              <>
                <p className="text-lg font-semibold leading-8">{isCorrect ? "إجابة صحيحة" : "ليست صحيحة تماماً"}</p>
                <p dir="ltr" lang="en" className="mt-1 font-english text-2xl leading-10">
                  {marked && !isCorrect
                    ? marked.words.map(({ word, right }, i) => (
                        <span key={i}>
                          {right ? word : <mark className="border-b-2 border-destructive bg-transparent font-bold text-foreground">{word}</mark>}{" "}
                        </span>
                      ))
                    : currentQuestion.audioText}
                </p>
                {marked && !isCorrect && (
                  <p className="text-[15px] leading-7 text-muted-foreground">
                    كتبت:{" "}
                    <bdi dir="ltr" lang="en" className="font-english">
                      {answer.trim()}
                    </bdi>
                  </p>
                )}
                {currentQuestion.audioTextTransliteration && (
                  <p data-no-translate className="text-[15px] leading-7 text-muted-foreground">
                    {currentQuestion.audioTextTransliteration}
                  </p>
                )}
                {showMeaning && (
                  <p data-no-translate className="text-[15px] leading-7 text-muted-foreground">
                    {currentQuestion.audioTextEnglish}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </SessionFrame>
    </AppShell>
  );
};

export default ListeningPractice;
