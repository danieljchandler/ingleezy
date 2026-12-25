import { forDialect, modulesFor } from "@/lib/glosses";
import { useDialect } from "@/contexts/DialectContext";
import { useState, useEffect, useMemo, useCallback } from "react";
import { ArabicKeyboardHint } from "@/components/shared/ArabicKeyboardHint";
import { useNavigate } from "react-router-dom";
import { BandTile } from "@/components/caption/BandTile";
import { toneAt } from "@/components/caption/tones";
import { EmptyState } from "@/components/layout/EmptyState";
import { InfoHint } from "@/components/InfoHint";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { SessionFrame } from "@/components/session/SessionFrame";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { playingFlag } from "@/lib/mountFlag";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";

type GameMode = "menu" | "matching" | "memory" | "fill-blank";

interface WordPair {
  id: string;
  word_arabic: string;
  word_english: string;
}

interface GameProps {
  words: WordPair[];
  onComplete: (score: number, total: number) => void;
  onExit: () => void;
}

const GameTitle = ({ title, how }: { title: string; how: string }) => (
  <div>
    <h1 className="font-sans text-xl font-semibold leading-8">{title}</h1>
    <p className="text-[13px] leading-5 text-muted-foreground">{how}</p>
  </div>
);

/** A tile in the two word games: plain, picked, matched (green) or a miss (amber). */
const tileClass = (state: "idle" | "picked" | "matched" | "wrong") =>
  cn(
    "break-words rounded-2xl px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    state === "idle" && "bg-card hover:bg-muted",
    state === "picked" && "bg-primary text-primary-foreground",
    state === "matched" && "bg-success text-success-foreground",
    state === "wrong" && "bg-destructive text-destructive-foreground",
  );

// ─── WORD MATCHING GAME ─────────────────────────
const WordMatchingGame = ({ words, onComplete, onExit }: GameProps) => {
  const gameWords = useMemo(() => words.slice(0, 6), [words]);
  // Anchored on the ENGLISH word: the learner reads the target language and
  // retrieves its meaning, not the other way round.
  const [selectedEnglish, setSelectedEnglish] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);

  const shuffledArabic = useMemo(
    () => [...gameWords].sort(() => Math.random() - 0.5),
    [gameWords]
  );

  const handleArabicClick = (word: WordPair) => {
    if (!selectedEnglish || matched.has(word.id)) return;

    if (word.word_english === selectedEnglish) {
      setMatched((prev) => new Set([...prev, word.id]));
      setSelectedEnglish(null);

      if (matched.size + 1 === gameWords.length) {
        setTimeout(() => onComplete(gameWords.length - mistakes, gameWords.length), 500);
      }
    } else {
      setWrongPair(word.id);
      setMistakes((m) => m + 1);
      setTimeout(() => {
        setWrongPair(null);
        setSelectedEnglish(null);
      }, 600);
    }
  };

  return (
    <SessionFrame
      className="min-h-0"
      onExit={onExit}
      position={matched.size}
      total={gameWords.length}
      meta={`${matched.size}/${gameWords.length} موصولة · ${mistakes} أخطاء`}
    >
      <GameTitle title="وصّل الأزواج" how="المس كلمة إنجليزية، ثم معناها" />
      <div data-no-translate dir="ltr" className="mt-4 grid grid-cols-2 gap-2">
        {/* English column — the anchor */}
        <div className="grid auto-rows-fr gap-2">
          {gameWords.map((w) => (
            <button
              key={w.id + "-en"}
              type="button"
              disabled={matched.has(w.id)}
              onClick={() => setSelectedEnglish(w.word_english)}
              className={cn(
                "min-h-14 font-english text-[17px] font-semibold",
                tileClass(matched.has(w.id) ? "matched" : selectedEnglish === w.word_english ? "picked" : "idle"),
              )}
            >
              {w.word_english}
            </button>
          ))}
        </div>

        {/* Arabic column — the meanings to match against */}
        <div className="grid auto-rows-fr gap-2">
          {shuffledArabic.map((w) => (
            <button
              key={w.id + "-ar"}
              type="button"
              dir="rtl"
              lang="ar"
              disabled={matched.has(w.id) || !selectedEnglish}
              onClick={() => handleArabicClick(w)}
              className={cn(
                "min-h-14 font-arabic text-[17px] font-semibold",
                tileClass(matched.has(w.id) ? "matched" : wrongPair === w.id ? "wrong" : "idle"),
              )}
            >
              {w.word_arabic}
            </button>
          ))}
        </div>
      </div>
    </SessionFrame>
  );
};

// ─── MEMORY CARD GAME ────────────────────────────
interface MemoryCard {
  id: string;
  text: string;
  pairId: string;
  isArabic: boolean;
}

const MemoryCardGame = ({ words, onComplete, onExit }: GameProps) => {
  const gameWords = useMemo(() => words.slice(0, 6), [words]);

  const cards = useMemo(() => {
    const c: MemoryCard[] = [];
    gameWords.forEach((w) => {
      c.push({ id: w.id + "-ar", text: w.word_arabic, pairId: w.id, isArabic: true });
      c.push({ id: w.id + "-en", text: w.word_english, pairId: w.id, isArabic: false });
    });
    return c.sort(() => Math.random() - 0.5);
  }, [gameWords]);

  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [selection, setSelection] = useState<MemoryCard[]>([]);
  const [moves, setMoves] = useState(0);
  const [locked, setLocked] = useState(false);

  const handleFlip = (card: MemoryCard) => {
    if (locked || flipped.has(card.id) || matched.has(card.pairId)) return;

    const newFlipped = new Set(flipped);
    newFlipped.add(card.id);
    setFlipped(newFlipped);

    const newSelection = [...selection, card];
    setSelection(newSelection);

    if (newSelection.length === 2) {
      setMoves((m) => m + 1);
      setLocked(true);

      if (newSelection[0].pairId === newSelection[1].pairId && newSelection[0].id !== newSelection[1].id) {
        // Match!
        setMatched((prev) => new Set([...prev, newSelection[0].pairId]));
        setSelection([]);
        setLocked(false);

        if (matched.size + 1 === gameWords.length) {
          setTimeout(() => onComplete(Math.max(0, gameWords.length * 2 - moves), gameWords.length * 2), 500);
        }
      } else {
        // No match
        setTimeout(() => {
          setFlipped((prev) => {
            const next = new Set(prev);
            next.delete(newSelection[0].id);
            next.delete(newSelection[1].id);
            return next;
          });
          setSelection([]);
          setLocked(false);
        }, 800);
      }
    }
  };

  return (
    <SessionFrame
      className="min-h-0"
      onExit={onExit}
      position={matched.size}
      total={gameWords.length}
      meta={`الأزواج: ${matched.size}/${gameWords.length} · المحاولات: ${moves}`}
    >
      <GameTitle title="بطاقات الذاكرة" how="اعثر على أزواج الكلمة ومعناها" />
      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {cards.map((card, i) => {
          const isMatched = matched.has(card.pairId);
          const isRevealed = flipped.has(card.id) || isMatched;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleFlip(card)}
              aria-label={isRevealed ? undefined : `بطاقة ${i + 1}`}
              className={cn(
                "flex aspect-square items-center justify-center",
                tileClass(isMatched ? "matched" : isRevealed ? "picked" : "idle"),
              )}
            >
              {isRevealed ? (
                <span
                  data-no-translate
                  dir={card.isArabic ? "rtl" : "ltr"}
                  lang={card.isArabic ? "ar" : "en"}
                  className={cn("min-w-0 break-words text-[17px] font-semibold leading-6", card.isArabic ? "font-arabic" : "font-english")}
                >
                  {card.text}
                </span>
              ) : (
                <span aria-hidden className="text-2xl font-bold text-muted-foreground/60">?</span>
              )}
            </button>
          );
        })}
      </div>
    </SessionFrame>
  );
};

// ─── FILL IN THE BLANK ──────────────────────────
const FillBlankGame = ({ words, onComplete, onExit }: GameProps) => {
  const gameWords = useMemo(() => words.slice(0, 8).sort(() => Math.random() - 0.5), [words]);
  const [current, setCurrent] = useState(0);
  const [input, setInput] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const [score, setScore] = useState(0);

  const word = gameWords[current];

  const isCorrect = !!word && input.trim().toLowerCase() === word.word_english.toLowerCase();

  const handleCheck = () => {
    setShowAnswer(true);
    if (isCorrect) setScore((s) => s + 1);
  };

  const handleNext = () => {
    if (current + 1 >= gameWords.length) {
      onComplete(score, gameWords.length);
      return;
    }
    setCurrent((c) => c + 1);
    setInput("");
    setShowAnswer(false);
  };

  if (!word) return null;

  return (
    <SessionFrame
      className="min-h-0"
      onExit={onExit}
      position={current + 1}
      total={gameWords.length}
      meta={`${current + 1}/${gameWords.length} · ${score} صحيحة`}
      action={
        showAnswer ? (
          <div className="space-y-3">
            <QuizVerdict correct={isCorrect}>
              {isCorrect ? "صحيح!" : <>الإجابة: <span dir="ltr" lang="en" data-no-translate className="font-english">{word.word_english}</span></>}
            </QuizVerdict>
            <Button size="lg" onClick={handleNext} className="w-full">
              {current + 1 >= gameWords.length ? "النتائج" : "التالي"}
            </Button>
          </div>
        ) : (
          <Button size="lg" onClick={handleCheck} disabled={!input.trim()} className="w-full">تحقق</Button>
        )
      }
    >
      <GameTitle title="أكمل الفراغ" how="كيف تقولها بالإنجليزية؟" />
      <div className="mt-6 text-center">
        <p dir="rtl" lang="ar" data-no-translate className="font-arabic text-[38px] font-semibold leading-[56px]">{word.word_arabic}</p>
        <input
          type="text"
          dir="ltr"
          lang="en"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={input}
          readOnly={showAnswer}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (showAnswer) handleNext();
            else if (input.trim()) handleCheck();
          }}
          placeholder="اكتبها بالإنجليزية…"
          aria-label="الكلمة بالإنجليزية"
          className={cn(
            "mt-4 h-16 w-full rounded-3xl border-2 bg-card px-4 text-center font-english text-2xl font-semibold outline-none transition-colors placeholder:text-base placeholder:font-normal",
            !showAnswer ? "border-input focus:border-foreground" : isCorrect ? "border-success" : "border-destructive",
          )}
          autoFocus
        />
        {!showAnswer && <ArabicKeyboardHint value={input} onFix={setInput} />}
      </div>
    </SessionFrame>
  );
};

const GAMES = {
  matching: {
    title: "توصيل الكلمات",
    subtitle: "وصّل الكلمات الإنجليزية بمعانيها",
    word: "Match",
    component: WordMatchingGame,
  },
  memory: {
    title: "بطاقات الذاكرة",
    subtitle: "اقلب البطاقات واعثر على الأزواج المتطابقة",
    word: "Memory",
    component: MemoryCardGame,
  },
  "fill-blank": {
    title: "أكمل الفراغ",
    subtitle: "اكتب الكلمة بالإنجليزية من معناها العربي",
    word: "Type it",
    component: FillBlankGame,
  },
};

// ─── MAIN PAGE ──────────────────────────────────
const VocabGames = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { activeDialect } = useDialect();
  const [mode, setMode] = useState<GameMode>("menu");
  const [words, setWords] = useState<WordPair[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ score: number; total: number; game: string } | null>(null);

  const fetchWords = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      // Try pre-approved game sets first
      const { data: gameSets } = await supabase
        .from("vocab_game_sets" as any)
        .select("*")
        .eq("status", "published")
        .limit(5);

      if (gameSets && gameSets.length > 0) {
        const picked = (gameSets as any[])[Math.floor(Math.random() * gameSets.length)];
        const pairs = (picked.word_pairs as any[]).map((wp: any, i: number) => ({
          id: `gs-${i}`,
          word_arabic: wp.word_arabic,
          word_english: wp.word_english,
        }));
        if (pairs.length >= 6) {
          setWords(pairs.sort(() => Math.random() - 0.5));
          setLoading(false);
          return;
        }
      }

      // Try user vocabulary, fall back to curriculum words
      if (user) {
        const { data } = await supabase
          .from("user_vocabulary")
          .select("id, word_arabic, word_english")
          .eq("user_id", user.id)
          .limit(20);

        if (data && data.length >= 6) {
          setWords(data.sort(() => Math.random() - 0.5));
          setLoading(false);
          return;
        }
      }

      // Fall back to vocabulary_words
      const { data, error } = await supabase
        .from("vocabulary_words")
        .select("id, word_arabic, word_english, glosses, dialect_module")
        .in("dialect_module", modulesFor(activeDialect))
        .limit(100);
      // Not "you need more words": there may be plenty, we could not read them.
      if (error) throw error;

      setWords((data || []).map((word) => forDialect(word, activeDialect)).sort(() => Math.random() - 0.5).slice(0, 20));
    } catch (error) {
      console.warn("Could not load words for the games", error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user, activeDialect]);

  useEffect(() => {
    fetchWords();
  }, [fetchWords]);

  const startGame = (gameMode: GameMode) => {
    setResult(null);
    setMode(gameMode);
    fetchWords();
  };

  const handleComplete = (score: number, total: number, gameName: string) => {
    setResult({ score, total, game: gameName });
  };

  const toMenu = () => {
    setResult(null);
    setMode("menu");
  };

  playingFlag.useRaise(mode !== "menu");

  if (failed) return <LoadFailed title="تعذّر تحميل الكلمات" onRetry={() => void fetchWords()} />;
  if (loading) return <RowsLoading rows={3} />;

  if (result) {
    const pct = Math.round((result.score / result.total) * 100);
    return (
      <ExerciseSummary
        title={`أنهيت ${result.game}!`}
        figure={`${pct}%`}
        caption={`${result.score} من ${result.total} صحيحة`}
        note={pct >= 80 ? "عمل ممتاز!" : pct >= 50 ? "جهد طيب! واصل التدريب." : "واصل، فالكلمات تثبت بالتكرار."}
        actions={
          <>
            <Button variant="outline" onClick={toMenu}>القائمة</Button>
            <Button onClick={() => startGame(mode)}>العب مرة أخرى</Button>
          </>
        }
      />
    );
  }

  if (mode !== "menu") {
    const Game = GAMES[mode].component;
    return (
      <div className="mx-auto max-w-2xl">
        <Game words={words} onExit={toMenu} onComplete={(s, t) => handleComplete(s, t, GAMES[mode].title)} />
      </div>
    );
  }

  return (
    <section>
      <h2 className="flex items-center gap-2 font-sans text-lg font-semibold leading-7">
        ألعاب المفردات <InfoHint {...PAGE_HINTS["vocab-games"]} />
      </h2>
      {words.length < 6 ? (
        <EmptyState
          title="تحتاج 6 كلمات على الأقل للعب"
          body="تعلّم بعض الكلمات أولاً، ثم عد!"
          action={<Button onClick={() => navigate("/learn")}>ابدأ التعلم</Button>}
        />
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {(Object.keys(GAMES) as (keyof typeof GAMES)[]).map((id, i) => (
            <BandTile
              key={id}
              title={GAMES[id].title}
              subtitle={GAMES[id].subtitle}
              word={GAMES[id].word}
              tone={toneAt(i)}
              onClick={() => startGame(id)}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default VocabGames;
