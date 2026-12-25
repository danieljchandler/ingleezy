import { useState, useEffect, type ReactNode } from "react";
import { ArabicKeyboardHint } from "@/components/shared/ArabicKeyboardHint";
import { Check, Languages } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BandTile } from "@/components/caption/BandTile";
import { InfoHint } from "@/components/InfoHint";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { SessionFrame } from "@/components/session/SessionFrame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDialect } from "@/contexts/DialectContext";
import { useAllWords } from "@/hooks/useAllWords";
import { useAuth } from "@/hooks/useAuth";
import { useAddXP } from "@/hooks/useGamification";
import { useUserLevel } from "@/hooks/useUserLevel";
import { supabase } from "@/integrations/supabase/client";
import { playingFlag } from "@/lib/mountFlag";
import { PAGE_HINTS } from "@/lib/pageHints";
import { markTaskCompletedToday } from "@/lib/todayCompletion";
import { cn } from "@/lib/utils";
import { hasArabic } from "@/lib/watch";

/**
 * One question, in the shape both sources share: the `daily-challenge`
 * generator and the published pool `curriculum-chat` writes. English is what
 * is practised and the learner's dialect is the scaffold, but keys are
 * Arabic-era where the pool fixed them: `sentenceEnglish` holds the DIALECT
 * meaning of an English `sentence`. Nothing here assumes a direction — a
 * string is set as English or as Arabic by what script it is in — so pool rows
 * written either way still read correctly.
 */
interface ChallengeQuestion {
  prompt?: string;
  answer?: string;
  options?: string[];
  sentence?: string;
  sentenceEnglish?: string;
  /** The answer's words, shuffled. With no options, tapped back into order. */
  scrambled?: string;
  hint?: string;
  arabic?: string;
  english?: string;
}

/**
 * How typed and tapped answers are compared: case, curly apostrophes, spacing
 * and closing punctuation are not what a daily challenge is testing.
 */
function normalizeAnswer(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[.!?\u060C,]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A string set in its own script: English as English, Arabic as Arabic. */
function Phrase({ text, english, arabic }: { text: string; english: string; arabic: string }) {
  return hasArabic(text) ? (
    <span dir="rtl" lang="ar" className={cn("font-arabic", arabic)}>{text}</span>
  ) : (
    <span lang="en" dir="ltr" className={cn("font-english", english)}>{text}</span>
  );
}

/** An English gap sentence, the gap drawn as a line until it is answered. */
function GapSentence({ sentence, fill }: { sentence: string; fill?: string }) {
  const parts = sentence.split(/_{2,}/);
  return (
    <p lang="en" dir="ltr" data-no-translate className="font-english text-2xl font-semibold leading-10">
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 &&
            (fill ? (
              <mark className="rounded-md bg-accent px-1.5 text-accent-foreground">{fill}</mark>
            ) : (
              <span aria-label="فراغ" className="mx-1 inline-block w-14 border-b-2 border-foreground/40 align-baseline" />
            ))}
        </span>
      ))}
    </p>
  );
}

interface Challenge {
  type: string;
  title: string;
  titleArabic: string;
  questions: ChallengeQuestion[];
}

const DailyChallenge = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const { difficulty: userDifficulty } = useUserLevel();
  const { data: allWords, refetch: refetchAllWords } = useAllWords();
  const addXP = useAddXP();

  // Restore persisted session
  const [savedSession] = useState<any>(() => {
    try {
      const raw = localStorage.getItem('session_daily_challenge');
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (Date.now() - entry.savedAt > 4 * 60 * 60 * 1000) {
        localStorage.removeItem('session_daily_challenge');
        return null;
      }
      return entry.data;
    } catch { return null; }
  });

  const [challenge, setChallenge] = useState<Challenge | null>(savedSession?.challenge ?? null);
  const [streakMultiplier, setStreakMultiplier] = useState(savedSession?.streakMultiplier ?? 1.0);
  const [baseXP, setBaseXP] = useState(savedSession?.baseXP ?? 15);
  const [currentIndex, setCurrentIndex] = useState(savedSession?.currentIndex ?? 0);
  const [score, setScore] = useState(savedSession?.score ?? 0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sessionComplete, setSessionComplete] = useState(savedSession?.sessionComplete ?? false);
  const [showMeaning, setShowMeaning] = useState(false);
  const [matchedPairs, setMatchedPairs] = useState<Set<number>>(new Set());
  const [matchSelected, setMatchSelected] = useState<{ side: 'arabic' | 'english'; index: number } | null>(null);
  const [shuffledEnglish, setShuffledEnglish] = useState<{ text: string; origIndex: number }[]>([]);
  // A question with no options is answered by tapping the words into order
  // (unscramble) or by typing; the pool's fill-blank and unscramble rows carry
  // no options, and until these existed they could not be answered at all.
  const [placed, setPlaced] = useState<number[]>([]);
  const [typed, setTyped] = useState("");

  // Persist session state
  useEffect(() => {
    if (!challenge) return;
    try {
      const entry = {
        data: { challenge, streakMultiplier, baseXP, currentIndex, score, sessionComplete },
        savedAt: Date.now(),
      };
      localStorage.setItem('session_daily_challenge', JSON.stringify(entry));
    } catch {}
  }, [challenge, streakMultiplier, baseXP, currentIndex, score, sessionComplete]);

  // Initialize shuffled english for match type
  useEffect(() => {
    if (challenge?.type === 'match' && challenge.questions.length > 0 && shuffledEnglish.length === 0) {
      const items = challenge.questions.map((q, i) => ({ text: q.english || '', origIndex: i }));
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      setShuffledEnglish(items);
    }
  }, [challenge, shuffledEnglish.length]);

  // Check if already completed today
  const { data: todayCompletion } = useQuery({
    queryKey: ["daily-challenge-completion", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const today = new Date().toISOString().split("T")[0];
      const { data } = await supabase
        .from("daily_challenge_completions" as any)
        .select("*")
        .eq("user_id", user.id)
        .eq("challenge_date", today)
        .maybeSingle();
      return data;
    },
    enabled: !!user,
  });

  // Get streak count
  const { data: streakData } = useQuery({
    queryKey: ["daily-challenge-streak", user?.id],
    queryFn: async () => {
      if (!user) return 0;
      const { data } = await supabase
        .from("daily_challenge_completions" as any)
        .select("challenge_date")
        .eq("user_id", user.id)
        .order("challenge_date", { ascending: false })
        .limit(30);

      if (!data || data.length === 0) return 0;

      let streak = 0;
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      for (let i = 0; i < data.length; i++) {
        const expected = new Date(today);
        expected.setDate(expected.getDate() - i);
        const dateStr = expected.toISOString().split("T")[0];

        if ((data[i] as any).challenge_date === dateStr) {
          streak++;
        } else {
          break;
        }
      }
      return streak;
    },
    enabled: !!user,
  });

  const currentQuestion = challenge?.questions[currentIndex];
  playingFlag.useRaise(!!challenge && !loading);

  const startChallenge = async () => {
    setLoading(true);
    try {
      // Try pre-approved content first
      const { data: approved } = await supabase
        .from("daily_challenges" as any)
        .select("*")
        .eq("status", "published")
        .limit(10);

      if (approved && approved.length > 0) {
        // Pick a random challenge
        const picked = (approved as any[])[Math.floor(Math.random() * approved.length)];
        setChallenge({
          type: picked.challenge_type,
          title: picked.title,
          titleArabic: picked.title_arabic,
          questions: picked.questions as ChallengeQuestion[],
        });
        setStreakMultiplier(1 + (streakData || 0) * 0.1);
        setBaseXP(15);
        setCurrentIndex(0);
        setScore(0);
        setSelectedAnswer(null);
        setShowResult(false);
        setPlaced([]);
        setTyped("");
        setSessionComplete(false);
        return;
      }

      // Fallback to live AI generation. The challenge words come from the
      // server-side learner profile (real SRS state, weak words first); this
      // list is only a cold-start fallback for a learner with no deck yet.
      // Start can be tapped before the words query has answered. Wait for it
      // rather than sending an empty hint, which would quietly build the
      // challenge from nothing of the learner's own.
      const words = allWords ?? (await refetchAllWords()).data ?? [];
      const wordsToUse = words.slice(0, 20);
      const { data, error } = await supabase.functions.invoke("daily-challenge", {
        body: {
          userVocab: wordsToUse.map((w) => ({
            word_arabic: w.word_arabic,
            word_english: w.word_english,
          })),
          streakDays: streakData || 0,
          dialect: activeDialect,
          difficulty: userDifficulty,
        },
      });

      if (error) throw error;

      setChallenge(data.challenge);
      setStreakMultiplier(data.streakMultiplier || 1.0);
      setBaseXP(data.baseXP || 15);
      setCurrentIndex(0);
      setScore(0);
      setSelectedAnswer(null);
      setShowResult(false);
      setPlaced([]);
      setTyped("");
      setSessionComplete(false);
    } catch (e) {
      console.error("Failed to load challenge:", e);
      toast.error("تعذّر تحميل تحدي اليوم");
    } finally {
      setLoading(false);
    }
  };

  /** `exact` for a picked option; typed and tapped answers are normalized. */
  const handleAnswer = (answer: string, exact = true) => {
    if (showResult || !currentQuestion?.answer) return;

    setSelectedAnswer(answer);
    const correct = exact
      ? answer === currentQuestion.answer
      : normalizeAnswer(answer) === normalizeAnswer(currentQuestion.answer);
    setIsCorrect(correct);
    setShowResult(true);

    if (correct) {
      setScore((prev) => prev + 1);
    }
  };

  const nextQuestion = async () => {
    if (currentIndex < (challenge?.questions.length || 0) - 1) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedAnswer(null);
      setShowResult(false);
      setPlaced([]);
      setTyped("");
    } else {
      // Complete
      setSessionComplete(true);
      markTaskCompletedToday("daily-challenge");
      const totalXP = Math.round(score * baseXP * streakMultiplier);

      if (isAuthenticated && user) {
        addXP.mutate({ amount: totalXP, reason: "daily_challenge" });

        // Save completion
        const today = new Date().toISOString().split("T")[0];
        await supabase.from("daily_challenge_completions" as any).insert({
          user_id: user.id,
          challenge_date: today,
          challenge_type: challenge?.type || "vocab",
          xp_earned: totalXP,
          score,
          max_score: challenge?.questions.length || 0,
        });
      }
    }
  };

  // Landing screen
  if (!challenge && !loading) {
    const alreadyCompleted = !!todayCompletion;
    const streak = streakData || 0;

    return (
      <section>
        <h2 className="flex items-center gap-2 font-sans text-lg font-semibold leading-7">
          تحدي اليوم <InfoHint {...PAGE_HINTS["daily-challenge"]} />
        </h2>
        <div className="mt-3 grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
          {alreadyCompleted ? (
            <div className="rounded-[28px] bg-card p-5">
              <p className="flex items-center gap-2 text-xl font-semibold leading-8">
                <Check className="h-6 w-6 text-success" aria-hidden />
                أنهيت التحدي!
              </p>
              <p className="mt-1 text-[15px] leading-7 text-muted-foreground">
                {`كسبت ${(todayCompletion as { xp_earned?: number }).xp_earned ?? 0} نقطة اليوم. عد غداً لتحدٍّ جديد.`}
              </p>
              <Button variant="outline" className="mt-4" onClick={() => navigate("/")}>العودة إلى الرئيسية</Button>
            </div>
          ) : (
            <BandTile
              size="lead"
              title="ابدأ تحدي اليوم"
              subtitle="أكمل تحدي اليوم لتحافظ على سلسلتك!"
              word="Today"
              onClick={startChallenge}
            />
          )}

          {isAuthenticated ? (
            <div className="flex items-baseline justify-between border-y border-border py-3">
              <span>
                <span className="block text-[15px] leading-7">يوم متتالي</span>
                {streak >= 3 && (
                  <span className="block text-[13px] leading-5 text-muted-foreground">{streak >= 7 ? "نقاط ×2" : "نقاط ×1.5"}</span>
                )}
              </span>
              <span className="font-display text-3xl font-bold leading-9 tabular-nums">{streak}</span>
            </div>
          ) : (
            <Button variant="outline" onClick={() => navigate("/auth")} className="w-full">
              سجّل دخولك لنتابع سلسلتك
            </Button>
          )}
        </div>
      </section>
    );
  }

  // Loading
  if (loading || !challenge || (challenge.type !== 'match' && !currentQuestion)) {
    return <LoadingPanel variant="page" statusOverride="نجهّز تحدي اليوم…" />;
  }

  // Session complete
  if (sessionComplete) {
    const totalXP = Math.round(score * baseXP * streakMultiplier);

    return (
      <ExerciseSummary
        title="أنهيت التحدي!"
        figure={`${score}/${challenge.questions.length}`}
        caption={`حصلت على ${totalXP} نقطة خبرة`}
        note={streakMultiplier > 1 ? `مكافأة السلسلة: ×${streakMultiplier}` : undefined}
        actions={<Button onClick={() => navigate("/")}>العودة إلى الرئيسية</Button>}
      />
    );
  }

  // Question view
  const tiles = currentQuestion?.scrambled?.split(/\s+/).filter(Boolean) ?? [];
  const hasOptions = !!currentQuestion?.options?.length;
  const isWordBank = !hasOptions && tiles.length > 0;
  const isTyped = !hasOptions && !isWordBank;

  /** A pair matched: score it, and finish the challenge on the last one. */
  const matchPair = (index: number) => {
    const newMatched = new Set(matchedPairs);
    newMatched.add(index);
    setMatchedPairs(newMatched);
    setScore((prev) => prev + 1);
    setMatchSelected(null);
    if (newMatched.size !== challenge.questions.length) return;

    setSessionComplete(true);
    markTaskCompletedToday("daily-challenge");
    const totalXP = Math.round(newMatched.size * baseXP * streakMultiplier);
    if (isAuthenticated && user) {
      addXP.mutate({ amount: totalXP, reason: "daily_challenge" });
      const today = new Date().toISOString().split("T")[0];
      supabase.from("daily_challenge_completions" as any).insert({
        user_id: user.id, challenge_date: today, challenge_type: "match",
        xp_earned: totalXP, score: newMatched.size, max_score: challenge.questions.length,
      });
    }
  };

  const missedPair = () => {
    setMatchSelected(null);
    toast.error("غير متطابقة، حاول مرة أخرى");
  };

  const matchTile = (state: "matched" | "selected" | "idle") =>
    cn(
      "min-h-14 w-full break-words rounded-2xl px-3 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      state === "matched" && "bg-success text-success-foreground",
      state === "selected" && "bg-primary text-primary-foreground",
      state === "idle" && "bg-card hover:bg-muted",
    );

  const total = challenge.questions.length;
  const isMatch = challenge.type === "match";
  const verdict = showResult && currentQuestion && !isMatch;

  let action: ReactNode = null;
  if (verdict) {
    action = (
      <div className="space-y-3">
        <QuizVerdict correct={isCorrect}>
          {isCorrect ? "صحيح!" : <>الجواب: <bdi data-no-translate>{currentQuestion.answer}</bdi></>}
        </QuizVerdict>
        <Button size="lg" onClick={nextQuestion} className="w-full">
          {currentIndex < total - 1 ? "التالي" : "اعرض النتيجة"}
        </Button>
      </div>
    );
  } else if (!isMatch && isWordBank) {
    action = (
      <Button
        size="lg"
        className="w-full"
        disabled={placed.length !== tiles.length}
        onClick={() => handleAnswer(placed.map((i) => tiles[i]).join(" "), false)}
      >
        تحقق
      </Button>
    );
  } else if (!isMatch && isTyped) {
    action = (
      <Button size="lg" type="submit" form="daily-typed" className="w-full" disabled={!typed.trim()}>تحقق</Button>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <SessionFrame
        className="min-h-0"
        onExit={() => navigate("/")}
        position={isMatch ? matchedPairs.size : currentIndex + 1}
        total={total}
        meta={`${isMatch ? matchedPairs.size : currentIndex + 1}/${total} · النتيجة: ${score}`}
        trailing={
          // Only where there is a meaning to reveal. Hidden by default so the
          // English is read before the dialect explains it.
          currentQuestion?.sentenceEnglish ? (
            <button
              type="button"
              role="switch"
              aria-checked={showMeaning}
              aria-label="أظهر المعنى"
              onClick={() => setShowMeaning(!showMeaning)}
              className={cn(
                "grid h-11 w-11 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                showMeaning ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              <Languages className="h-5 w-5" aria-hidden />
            </button>
          ) : undefined
        }
        action={action}
      >
        <p data-no-translate className="flex flex-wrap items-baseline gap-x-2 text-[13px] leading-5 text-muted-foreground">
          <span>{challenge.titleArabic}</span>
          <span lang="en" dir="ltr" className="font-english">{challenge.title}</span>
        </p>

        {/* The question (every type but match) */}
        {!isMatch && currentQuestion && (
          <div className="mt-2 space-y-2">
            {currentQuestion.prompt && (
              <p data-no-translate>
                <Phrase text={currentQuestion.prompt} english="text-2xl font-semibold leading-9" arabic="text-2xl font-semibold leading-10" />
              </p>
            )}
            {currentQuestion.sentence &&
              (hasArabic(currentQuestion.sentence) ? (
                <p dir="rtl" lang="ar" data-no-translate className="font-arabic text-xl leading-9">{currentQuestion.sentence}</p>
              ) : (
                <GapSentence
                  sentence={currentQuestion.sentence}
                  fill={showResult ? currentQuestion.answer : undefined}
                />
              ))}
            {showMeaning && currentQuestion.sentenceEnglish && (
              <p data-no-translate className="text-[15px] leading-7 text-muted-foreground">
                <Phrase text={currentQuestion.sentenceEnglish} english="" arabic="" />
              </p>
            )}
            {currentQuestion.scrambled && hasOptions && (
              <p data-no-translate>
                <Phrase text={currentQuestion.scrambled} english="text-xl leading-8" arabic="text-xl leading-9" />
              </p>
            )}
            {currentQuestion.hint && (
              <p className="text-sm leading-6 text-muted-foreground">
                تلميح: <bdi data-no-translate>{currentQuestion.hint}</bdi>
              </p>
            )}
          </div>
        )}

        {/* Match: English on one side, the dialect on the other */}
        {isMatch && (
          <>
            <p className="mt-1 text-xl font-semibold leading-8">اضغط كلمة إنجليزية، ثم اضغط معناها</p>
            <div data-no-translate dir="ltr" className="mt-4 grid grid-cols-2 gap-2">
              <div className="grid auto-rows-fr gap-2">
                {challenge.questions.map((q, i) => {
                  const isMatched = matchedPairs.has(i);
                  const isSelected = matchSelected?.side === 'arabic' && matchSelected.index === i;
                  return (
                    <button
                      key={`ar-${i}`}
                      type="button"
                      disabled={isMatched}
                      onClick={() => {
                        if (isMatched) return;
                        if (matchSelected?.side === 'english') {
                          if (shuffledEnglish[matchSelected.index].origIndex === i) matchPair(i);
                          else missedPair();
                        } else {
                          setMatchSelected({ side: 'arabic', index: i });
                        }
                      }}
                      className={matchTile(isMatched ? "matched" : isSelected ? "selected" : "idle")}
                    >
                      <Phrase text={q.arabic ?? ""} english="text-[17px] font-semibold" arabic="text-[17px] font-semibold" />
                    </button>
                  );
                })}
              </div>
              <div className="grid auto-rows-fr gap-2">
                {shuffledEnglish.map((item, i) => {
                  const isMatched = matchedPairs.has(item.origIndex);
                  const isSelected = matchSelected?.side === 'english' && matchSelected.index === i;
                  return (
                    <button
                      key={`en-${i}`}
                      type="button"
                      disabled={isMatched}
                      onClick={() => {
                        if (isMatched) return;
                        if (matchSelected?.side === 'arabic') {
                          if (item.origIndex === matchSelected.index) matchPair(item.origIndex);
                          else missedPair();
                        } else {
                          setMatchSelected({ side: 'english', index: i });
                        }
                      }}
                      className={matchTile(isMatched ? "matched" : isSelected ? "selected" : "idle")}
                    >
                      <Phrase text={item.text} english="text-[17px] font-semibold" arabic="text-[17px] font-semibold" />
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Options */}
        {!isMatch && hasOptions && currentQuestion?.options && (
          <div role="group" aria-label="الخيارات" className="mt-5 space-y-2">
            {currentQuestion.options.map((option, i) => (
              <AnswerChoice
                key={i}
                arabic={hasArabic(option)}
                answered={showResult}
                isAnswer={option === currentQuestion.answer}
                isPicked={selectedAnswer === option}
                onPick={() => handleAnswer(option)}
              >
                {option}
              </AnswerChoice>
            ))}
          </div>
        )}

        {/* Word order: tap the words into the sentence, tap one to take it back */}
        {!isMatch && isWordBank && (
          <div className="mt-5 space-y-5">
            <div
              role="group"
              aria-label="جملتك"
              dir="ltr"
              className={cn(
                "flex min-h-[72px] flex-wrap items-center gap-2 rounded-3xl border-2 p-3 transition-colors",
                showResult ? (isCorrect ? "border-success" : "border-destructive") : "border-input",
              )}
            >
              {placed.map((tileIndex, position) => (
                <button
                  key={`${tileIndex}-${position}`}
                  type="button"
                  data-no-translate
                  disabled={showResult}
                  onClick={() => setPlaced((prev) => prev.filter((_, p) => p !== position))}
                  className="min-h-11 rounded-xl bg-primary px-3 py-2 font-english text-[17px] font-semibold text-primary-foreground"
                  lang="en"
                >
                  {tiles[tileIndex]}
                </button>
              ))}
            </div>
            <div role="group" aria-label="الكلمات" dir="ltr" className="flex flex-wrap gap-2">
              {tiles.map((tile, i) => (
                <button
                  key={i}
                  type="button"
                  data-no-translate
                  disabled={showResult || placed.includes(i)}
                  onClick={() => setPlaced((prev) => [...prev, i])}
                  className={cn(
                    "min-h-11 rounded-xl bg-card px-3 py-2 font-english text-[17px] font-semibold transition-colors hover:bg-muted",
                    placed.includes(i) && "invisible",
                  )}
                  lang="en"
                >
                  {tile}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Typed: a question with nothing to pick from */}
        {!isMatch && isTyped && currentQuestion && (
          <form
            id="daily-typed"
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) handleAnswer(typed, false);
            }}
          >
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={showResult}
              aria-label="جوابك بالإنجليزية"
              placeholder="اكتب الجواب بالإنجليزية"
              lang="en"
              dir="ltr"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className={cn(
                "h-16 rounded-3xl border-2 text-center font-english text-2xl font-semibold placeholder:font-sans placeholder:text-base placeholder:font-normal disabled:opacity-100",
                showResult && (isCorrect ? "border-success" : "border-destructive"),
              )}
            />
            {!showResult && <ArabicKeyboardHint value={typed} onFix={setTyped} />}
          </form>
        )}
      </SessionFrame>
    </div>
  );
};

export default DailyChallenge;
