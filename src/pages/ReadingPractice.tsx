import { useState, useEffect, useMemo, useRef } from "react";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BandTile } from "@/components/caption/BandTile";
import { WordRow } from "@/components/caption/WordRow";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { LevelPicker } from "@/components/practice/LevelPicker";
import { KeyWords } from "@/components/reading/KeyWords";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { SessionFrame } from "@/components/session/SessionFrame";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { MarkUnknownsToggle } from "@/components/shared/MarkUnknownsToggle";
import { ReaderTools } from "@/components/shared/ReaderTools";
import { SaveUnknownsBar } from "@/components/shared/SaveUnknownsBar";
import { SentenceReader } from "@/components/shared/SentenceReader";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { MarkUnknownsProvider } from "@/contexts/MarkUnknownsContext";
import { useAuth } from "@/hooks/useAuth";
import { useAddXP } from "@/hooks/useGamification";
import { useSaveTappedWord } from "@/hooks/useSaveTappedWord";
import { supabase } from "@/integrations/supabase/client";
import { PAGE_HINTS } from "@/lib/pageHints";
import { markTaskCompletedToday } from "@/lib/todayCompletion";

type Difficulty = "beginner" | "intermediate" | "advanced";
type Mode = "select" | "passage" | "qa";

interface VocabItem {
  arabic: string;
  english: string;
  inContext: string;
}

interface PassageLine {
  /** The sentence as read — English is the studied language. */
  english: string;
  /** Dialect-Arabic translation (scaffold). */
  arabic: string;
  /** Word-for-word Arabic gloss preserving the English word order. */
  literal?: string;
}

interface Question {
  /** The question, in English. */
  question: string;
  questionArabic: string;
  options: { text: string; textArabic: string; correct: boolean }[];
}

interface Passage {
  title: string;
  titleArabic: string;
  lines: PassageLine[];
  passage?: string;
  passageEnglish?: string;
  difficulty: Difficulty;
  vocabulary: VocabItem[];
  questions: Question[];
}

interface QAMessage {
  role: "user" | "assistant";
  content: string;
  lines?: PassageLine[];
  vocabulary?: VocabItem[];
  followUp?: string;
}

/**
 * Hard ceiling on a passage generation. The edge function budgets itself
 * GENERATION_BUDGET_MS (95s) and returns a real error past that; this is that
 * plus network slack. Without it a slow or wedged request left the learner on
 * an indefinite "Generating passage..." spinner with no way back.
 */
const PASSAGE_TIMEOUT_MS = 110_000;

/** The pre-check for a hand-published passage is a plain indexed select. */
const LIBRARY_QUERY_TIMEOUT_MS = 10_000;

class PassageTimeoutError extends Error {
  constructor() {
    super("Passage generation timed out");
    this.name = "PassageTimeoutError";
  }
}

/** Reject with PassageTimeoutError if `promise` hasn't settled in `ms`. */
const withTimeout = <T,>(promise: PromiseLike<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new PassageTimeoutError()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer)) as Promise<T>;
};

const LEVELS: Record<Difficulty, { label: string; word: string; xp: number }> = {
  beginner: { label: "مبتدئ", word: "Easy", xp: 10 },
  intermediate: { label: "متوسط", word: "Medium", xp: 15 },
  advanced: { label: "متقدّم", word: "Hard", xp: 20 },
};

/** Back to the step before, in the header's corner. */
const BackLink = ({ onClick, children }: { onClick: () => void; children: string }) => (
  <button
    type="button"
    onClick={onClick}
    className="-my-2 inline-flex min-h-11 items-center gap-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <ChevronBack className="h-3.5 w-3.5" aria-hidden />
    {children}
  </button>
);

const ReadingPractice = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const addXP = useAddXP();
  const saveWord = useSaveTappedWord("reading-practice");

  // Session-persisted state
  const [savedSession, setSavedSession] = useState<{
    difficulty: Difficulty | null;
    passage: Passage | null;
    currentQuestion: number;
    answers: (number | null)[];
    showResults: boolean;
    quizStarted: boolean;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('session_reading_practice');
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (Date.now() - entry.savedAt > 4 * 60 * 60 * 1000) {
        localStorage.removeItem('session_reading_practice');
        return null;
      }
      return entry.data;
    } catch { return null; }
  });

  const [mode, setMode] = useState<Mode>("select");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(savedSession?.difficulty ?? null);
  const [passage, setPassage] = useState<Passage | null>(savedSession?.passage ?? null);

  usePageAiContext(
    useMemo(
      () =>
        passage
          ? {
              kind: "passage" as const,
              title: passage.title,
              summary: `Reading a ${passage.difficulty} practice passage.`,
              content: passage.lines.map((l) => l.english).join(" "),
            }
          : null,
      [passage],
    ),
  );
  const [loading, setLoading] = useState(false);
  const [customTopic, setCustomTopic] = useState("");
  /** The level that could not be written, kept so "try again" knows which. */
  const [failed, setFailed] = useState<{ level: Difficulty; slow: boolean } | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState(savedSession?.currentQuestion ?? 0);
  const [answers, setAnswers] = useState<(number | null)[]>(savedSession?.answers ?? []);
  const [showResults, setShowResults] = useState(savedSession?.showResults ?? false);
  const [quizStarted, setQuizStarted] = useState(savedSession?.quizStarted ?? false);
  const [showArabic, setShowArabic] = useState(false);


  // Q&A state
  const [qaMessages, setQaMessages] = useState<QAMessage[]>([]);
  const [qaInput, setQaInput] = useState("");
  const [qaLoading, setQaLoading] = useState(false);
  const [qaDifficulty, setQaDifficulty] = useState<Difficulty>("beginner");
  const chatEndRef = useRef<HTMLDivElement>(null);
  /** Bumped per generation so a cancelled request can't land on the screen later. */
  const loadRequestRef = useRef(0);

  // Restore passage mode if we had a saved session
  useEffect(() => {
    if (savedSession?.passage && savedSession?.difficulty) {
      setMode("passage");
    }
  }, []);

  // Persist important state to localStorage
  useEffect(() => {
    if (!passage) return;
    try {
      const entry = {
        data: { difficulty, passage, currentQuestion, answers, showResults, quizStarted },
        savedAt: Date.now(),
      };
      localStorage.setItem('session_reading_practice', JSON.stringify(entry));
    } catch {}
  }, [difficulty, passage, currentQuestion, answers, showResults, quizStarted]);

  // Scroll to bottom of Q&A chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [qaMessages, qaLoading]);

  /** Normalize passage data */
  const normalizePassage = (raw: any): Passage => {
    let lines: PassageLine[] = raw.lines || [];
    if (lines.length === 0 && raw.passage) {
      // Editorial rows store the passage as one ENGLISH block; the Arabic
      // scaffold (when the library carries one) is paired by position.
      const englishSentences = raw.passage.split(/(?<=[.!?])\s+/).filter(Boolean);
      const arabicSentences = (raw.passageArabic || "").split(/(?<=[.!؟،])\s+/).filter(Boolean);
      lines = englishSentences.map((sentence: string, i: number) => ({
        english: sentence.trim(),
        arabic: (arabicSentences[i] || "").trim(),
      }));
    }
    return {
      title: raw.title,
      titleArabic: raw.titleArabic || raw.title_arabic || "",
      lines: lines.map((l) => ({
        english: l.english,
        arabic: l.arabic,
        literal: l.literal || undefined,
      })),
      difficulty: raw.difficulty,
      vocabulary: raw.vocabulary || [],
      questions: raw.questions || [],
    };
  };

  const loadPassage = async (selectedDifficulty: Difficulty) => {
    const requestId = ++loadRequestRef.current;
    const isStale = () => loadRequestRef.current !== requestId;

    setDifficulty(selectedDifficulty);
    setMode("passage");
    setLoading(true);
    setPassage(null);
    setQuizStarted(false);
    setCurrentQuestion(0);
    setAnswers([]);
    setShowResults(false);
    setFailed(null);

    try {
      // Bounded too: this runs before the edge function, so a stalled query here
      // hung the spinner just as effectively as a stalled generation did. It is
      // only a shortcut to a hand-published passage though, so if it stalls we
      // fall through and generate rather than failing the whole load.
      let approved: unknown[] | null = null;
      try {
        const res = await withTimeout(
          supabase
            .from("reading_passages" as any)
            .select("*")
            .eq("status", "published")
            .eq("difficulty", selectedDifficulty)
            .eq("dialect", activeDialect)
            .limit(10),
          LIBRARY_QUERY_TIMEOUT_MS,
        );
        approved = res.data as unknown[] | null;
      } catch (e) {
        console.warn("Published-passage lookup failed; generating instead", e);
      }

      if (isStale()) return;

      if (approved && approved.length > 0) {
        const picked = (approved as any[])[Math.floor(Math.random() * approved.length)];
        const p = normalizePassage({
          title: picked.title,
          titleArabic: picked.title_arabic ?? picked.titleArabic ?? "",
          passage: picked.passage,
          passageArabic: picked.passage_arabic ?? "",
          lines: picked.lines,
          difficulty: selectedDifficulty,
          vocabulary: picked.vocabulary,
          questions: picked.questions,
        });
        setPassage(p);
        setAnswers(new Array(p.questions.length).fill(null));
        return;
      }

      // No userVocab: the passage is now built from a server-side learner
      // profile (supabase/functions/_shared/learnerProfile.ts) using real SRS
      // state. What used to be sent here was `useAllWords` — the entire
      // curriculum vocabulary, shuffled — described to the model as "words the
      // student knows", which is exactly what it wasn't.
      // One silent re-attempt: the server now returns an honest 503 the moment
      // its own generation budget is spent, and a second try usually lands
      // because the slow/flaky drafting model is skipped on the retry path.
      const invokePassage = () =>
        withTimeout(
          supabase.functions.invoke("reading-passage", {
            body: {
              difficulty: selectedDifficulty,
              topic: customTopic.trim() || undefined,
              dialect: activeDialect,
            },
          }),
          PASSAGE_TIMEOUT_MS,
        );

      let { data, error } = await invokePassage();
      if (!isStale() && (error || !data?.passage)) {
        console.warn("Passage generation failed; retrying once", error);
        ({ data, error } = await invokePassage());
      }

      if (isStale()) return;
      if (error) throw error;

      if (data.passage) {
        const p = normalizePassage(data.passage);
        setPassage(p);
        setAnswers(new Array(p.questions.length).fill(null));
      } else {
        throw new Error("No passage generated");
      }
    } catch (e) {
      if (isStale()) return;
      console.error("Failed to load passage:", e);
      setFailed({ level: selectedDifficulty, slow: e instanceof PassageTimeoutError });
      setDifficulty(null);
    } finally {
      if (!isStale()) {
        setLoading(false);
      }
    }
  };

  const saveKeyWord = (word: { english: string; arabic: string }) =>
    saveWord({ english: word.english, arabic: word.arabic } as Parameters<typeof saveWord>[0]);

  const handleAnswer = (optionIndex: number) => {
    if (answers[currentQuestion] !== null) return;
    const newAnswers = [...answers];
    newAnswers[currentQuestion] = optionIndex;
    setAnswers(newAnswers);

    const question = passage?.questions[currentQuestion];
    if (question?.options[optionIndex]?.correct && isAuthenticated) {
      const xpAmount = LEVELS[difficulty!].xp;
      addXP.mutate({ amount: xpAmount, reason: "reading" });
    }
  };

  const nextQuestion = () => {
    if (currentQuestion < (passage?.questions.length || 0) - 1) {
      setCurrentQuestion((prev) => prev + 1);
    } else {
      setShowResults(true);
      markTaskCompletedToday("reading");
    }
  };

  const resetSession = () => {
    // Orphan any in-flight generation so a late response can't yank the learner
    // back onto a passage they already walked away from.
    loadRequestRef.current++;
    setLoading(false);
    setMode("select");
    setDifficulty(null);
    setPassage(null);
    setQuizStarted(false);
    setCurrentQuestion(0);
    setAnswers([]);
    setShowResults(false);
    setFailed(null);
    localStorage.removeItem('session_reading_practice');
  };

  // ─── Q&A functions ───

  const sendQAQuestion = async (questionText?: string) => {
    const text = questionText || qaInput.trim();
    if (!text || qaLoading) return;

    const userMsg: QAMessage = { role: "user", content: text };
    setQaMessages((prev) => [...prev, userMsg]);
    setQaInput("");
    setQaLoading(true);

    try {
      // Build history for context (last 6 messages)
      const recentHistory = qaMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.role === "user" ? m.content : m.lines?.map((l) => l.english).join(" ") || m.content,
      }));

      const { data, error } = await supabase.functions.invoke("reading-qa", {
        body: {
          question: text,
          difficulty: qaDifficulty,
          dialect: activeDialect,
          history: recentHistory,
        },
      });

      if (error) throw error;

      const answer = data?.answer;
      if (answer) {
        const assistantMsg: QAMessage = {
          role: "assistant",
          content: answer.lines?.map((l: PassageLine) => l.english).join(" ") || "",
          lines: answer.lines || [],
          vocabulary: answer.vocabulary || [],
          followUp: answer.followUp || undefined,
        };
        setQaMessages((prev) => [...prev, assistantMsg]);

        if (isAuthenticated) {
          addXP.mutate({ amount: 5, reason: "reading" });
        }
      } else {
        throw new Error("No answer");
      }
    } catch (e) {
      console.error("Q&A error:", e);
      toast.error("لم يصلنا جواب. حاول مرة أخرى.");
      setQaInput(text);
      // Remove the user message if we failed
      setQaMessages((prev) => prev.slice(0, -1));
    } finally {
      setQaLoading(false);
    }
  };

  const resetQA = () => {
    setQaMessages([]);
    setQaInput("");
  };

  // Annotated so the accumulator isn't inferred from the (nullable) element type.
  const score = answers.reduce<number>((acc, ans, idx) => {
    if (ans !== null && passage?.questions[idx]?.options[ans]?.correct) return acc + 1;
    return acc;
  }, 0);

  // ── Mode selection ──
  if (mode === "select") {
    return (
      <AppShell wide>
        <div className="mb-3 empty:hidden"><PageCorner /></div>
        <PageHeader
          section="قراءة"
          title="تمرين القراءة"
          word="Reading"
          subtitle="اقرأ بالإنجليزية، والمس أي كلمة لترى معناها."
          hint={PAGE_HINTS["reading-practice"]}
        />
        <div className="grid gap-3 md:grid-cols-2">
          <BandTile
            title="اقرأ نصاً"
            subtitle="قصة أو موقف، ثم أسئلة فهم"
            word="Read"
            onClick={() => setMode("passage")}
          />
          <BandTile
            title="اسأل أي شيء"
            subtitle="اسأل عن أي موضوع واقرأ الجواب بالإنجليزية"
            word="Ask"
            tone="graphite"
            onClick={() => setMode("qa")}
          />
        </div>
      </AppShell>
    );
  }

  // ── Q&A Mode ──
  if (mode === "qa") {
    return (
      <AppShell>
        <div className="flex h-[calc(100dvh-7.5rem)] flex-col lg:h-[calc(100dvh-6rem)]">
          <div className="shrink-0">
            <PageHeader
              section={<BackLink onClick={() => { resetQA(); setMode("select"); }}>القراءة</BackLink>}
              title="اسأل أي شيء"
              className="mb-3"
              action={
                qaMessages.length > 0 && (
                  <Button variant="ghost" size="icon" onClick={resetQA} aria-label="ابدأ من جديد">
                    <RotateCcw />
                  </Button>
                )
              }
            />
            <LevelPicker value={qaDifficulty} onChange={setQaDifficulty} label="مستوى الجواب" />
          </div>

          <div className="mt-4 min-h-0 flex-1 space-y-5 overflow-y-auto pb-3">
            {qaMessages.length === 0 && !qaLoading && (
              <div>
                <p className="text-[15px] leading-7 text-muted-foreground">
                  اسأل بالعربية أو بالإنجليزية، ويصلك الجواب بالإنجليزية. المس أي كلمة لترى معناها.
                </p>
                <ul className="mt-3">
                  {[
                    "كيف الطقس في دبي هذه الأيام؟",
                    "حدّثني عن القهوة العربية",
                    "كيف يسلّم الناس بعضهم على بعض؟",
                    "ماذا تأكلون في الفطور؟",
                  ].map((suggestion) => (
                    <li key={suggestion}>
                      <button
                        type="button"
                        onClick={() => sendQAQuestion(suggestion)}
                        className="flex min-h-14 w-full items-center border-b border-border text-start text-[17px] font-semibold leading-7 transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {suggestion}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {qaMessages.map((msg, msgIdx) =>
              msg.role === "user" ? (
                <p
                  key={msgIdx}
                  dir="auto"
                  data-no-translate
                  className="ms-auto w-fit max-w-[85%] rounded-[22px] rounded-ee-md bg-primary px-4 py-2.5 text-[15px] leading-7 text-primary-foreground"
                >
                  {msg.content}
                </p>
              ) : (
                <div key={msgIdx} className="space-y-3">
                  <SentenceReader
                    body={msg.content}
                    sentences={msg.lines}
                    source="reading-practice"
                    onSaveWord={saveWord}
                  />
                  <KeyWords title="كلمات مهمة" words={msg.vocabulary ?? []} onSave={saveKeyWord} />
                  {msg.followUp && (
                    <Button
                      variant="outline"
                      data-no-translate
                      dir="auto"
                      onClick={() => sendQAQuestion(msg.followUp!)}
                      disabled={qaLoading}
                      className="h-auto min-h-11 whitespace-normal py-2 text-start"
                    >
                      {msg.followUp}
                    </Button>
                  )}
                </div>
              ),
            )}

            {qaLoading && (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                نكتب الجواب…
              </p>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); sendQAQuestion(); }}
            className="flex shrink-0 items-center gap-2 border-t border-border pt-3"
          >
            <input
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder="اكتب سؤالك…"
              aria-label="سؤالك"
              dir="auto"
              className="h-12 min-w-0 flex-1 rounded-full border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              disabled={qaLoading}
            />
            <Button type="submit" size="icon" disabled={qaLoading || !qaInput.trim()} aria-label="أرسل" className="h-12 w-12 shrink-0 rounded-full">
              <Send className="rtl:-scale-x-100" />
            </Button>
          </form>
        </div>
      </AppShell>
    );
  }

  // ── Passage: Difficulty selection ──
  if (!difficulty) {
    return (
      <AppShell>
        <PageHeader
          section={<BackLink onClick={() => { setFailed(null); setMode("select"); }}>القراءة</BackLink>}
          title="اقرأ نصاً"
          subtitle="نكتب لك نصاً بالإنجليزية، ثم نسألك عنه."
        />
        {failed && (
          <LoadFailed
            variant="inline"
            title={failed.slow ? "تأخّرت كتابة النص" : "تعذّرت كتابة النص"}
            onRetry={() => loadPassage(failed.level)}
          />
        )}
        <label htmlFor="custom-topic" className="text-[15px] font-semibold leading-7">
          صف الموقف (اختياري)
        </label>
        <Textarea
          id="custom-topic"
          value={customTopic}
          onChange={(e) => setCustomTopic(e.target.value)}
          placeholder="مثلاً: طلب قهوة في مقهى، زيارة الطبيب، التسوّق…"
          className="mt-1.5 min-h-24 text-base"
          maxLength={200}
        />
        {customTopic.length > 0 && (
          <p dir="ltr" className="mt-1 text-start text-xs tabular-nums text-muted-foreground">{customTopic.length}/200</p>
        )}
        <h2 className="mt-6 border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">اختر المستوى</h2>
        {(Object.keys(LEVELS) as Difficulty[]).map((level) => (
          <WordRow
            key={level}
            title={LEVELS[level].label}
            subtitle={`${LEVELS[level].xp} نقطة لكل إجابة صحيحة`}
            word={LEVELS[level].word}
            onClick={() => loadPassage(level)}
            disabled={loading}
          />
        ))}
      </AppShell>
    );
  }

  // ── Loading ──
  if (loading || !passage) {
    return (
      <AppShell>
        {/*
          The longest wait in the app (PASSAGE_TIMEOUT_MS = 110s), so the deck
          gets a slower dwell — seven messages at 6s land the last one around
          36s and hold it from there.
        */}
        <LoadingPanel task="passage" variant="page" size="lg" intervalMs={6000}>
          <Button variant="outline" onClick={resetSession}>إلغاء</Button>
        </LoadingPanel>
      </AppShell>
    );
  }

  const total = passage.questions.length;

  // ── Results ──
  if (showResults) {
    return (
      <AppShell>
        <ExerciseSummary
          title="أنهيت القراءة!"
          figure={`${score}/${total}`}
          caption="إجابات صحيحة"
          note={
            score === total
              ? "فهمت النص كله."
              : score >= total / 2
                ? "فهمت أغلب النص. اقرأ مرة أخرى الجمل التي أخطأت في أسئلتها."
                : "النص صعب عليك قليلاً. اقرأه مرة أخرى، أو جرّب مستوى أسهل."
          }
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setShowResults(false);
                  setQuizStarted(false);
                  setCurrentQuestion(0);
                  setAnswers(new Array(total).fill(null));
                }}
              >
                اقرأ النص مرة أخرى
              </Button>
              <Button onClick={resetSession}>نص جديد</Button>
            </>
          }
        >
          <Button variant="ghost" className="w-full" onClick={() => navigate("/")}>الصفحة الرئيسية</Button>
        </ExerciseSummary>
      </AppShell>
    );
  }

  // ── Quiz ──
  if (quizStarted && total > 0) {
    const question = passage.questions[currentQuestion];
    const picked = answers[currentQuestion] ?? null;
    const answered = picked !== null;
    const right = answered && !!question.options[picked]?.correct;
    return (
      <AppShell>
        <SessionFrame
          className="min-h-0"
          // Back to the text, not out of it: looking something up is part of reading.
          onExit={() => setQuizStarted(false)}
          position={currentQuestion + 1}
          total={total}
          meta={`سؤال ${currentQuestion + 1} من ${total}`}
          action={
            answered && (
              <div className="space-y-3">
                <QuizVerdict correct={right}>
                  {right ? "إجابة صحيحة" : "الإجابة الصحيحة هي المظللة بالأخضر"}
                </QuizVerdict>
                <Button size="lg" className="w-full" onClick={nextQuestion}>
                  {currentQuestion < total - 1 ? "السؤال التالي" : "اعرض النتيجة"}
                </Button>
              </div>
            )
          }
        >
          <div data-no-translate>
            <p dir="ltr" lang="en" className="font-english text-2xl font-semibold leading-9">{question.question}</p>
            {showArabic && question.questionArabic && (
              <p dir="rtl" lang="ar" className="mt-1 font-arabic text-[15px] leading-7 text-muted-foreground">{question.questionArabic}</p>
            )}
          </div>
          <div className="mt-5 space-y-2">
            {question.options.map((option, i) => (
              <AnswerChoice
                key={i}
                gloss={showArabic ? option.textArabic : undefined}
                answered={answered}
                isAnswer={option.correct}
                isPicked={picked === i}
                onPick={() => handleAnswer(i)}
              >
                {option.text}
              </AnswerChoice>
            ))}
          </div>
        </SessionFrame>
      </AppShell>
    );
  }

  // ── Reading ──
  return (
    <AppShell wide>
      <PageHeader
        section={<BackLink onClick={resetSession}>نص آخر</BackLink>}
        meta={LEVELS[difficulty].label}
        title={<span dir="ltr" lang="en" data-no-translate className="font-english">{passage.title}</span>}
        subtitle={showArabic && passage.titleArabic ? <span data-no-translate>{passage.titleArabic}</span> : undefined}
        className="mb-3"
      />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
        <div>
          <ReaderTools arabic={showArabic} onArabic={setShowArabic}>
            <MarkUnknownsToggle />
          </ReaderTools>
          <SentenceReader
            body={passage.lines.map((line) => line.english).join(" ")}
            sentences={passage.lines}
            source="reading-practice"
            revealByDefault={showArabic}
            onSaveWord={saveWord}
          />
        </div>
        <div className="mt-6 lg:sticky lg:top-6 lg:mt-14 lg:self-start">
          <KeyWords title="كلمات مهمة" words={passage.vocabulary} showArabic={showArabic} onSave={saveKeyWord} />
          {total > 0 && (
            <Button size="lg" className="mt-6 w-full" onClick={() => setQuizStarted(true)}>
              {answers.some((a) => a !== null) ? "أكمل أسئلة الفهم" : "ابدأ أسئلة الفهم"}
            </Button>
          )}
        </div>
      </div>
      <SaveUnknownsBar source="reading-practice" />
    </AppShell>
  );
};

const ReadingPracticePage = () => (
  <MarkUnknownsProvider>
    <ReadingPractice />
  </MarkUnknownsProvider>
);

export default ReadingPracticePage;
