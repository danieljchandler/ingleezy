import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  useBattle,
  useSubmitChallengerScore,
  useSubmitOpponentScore,
  type BattleQuestion,
} from '@/hooks/useVocabBattles';
import { StatBand } from '@/components/caption/StatBand';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/layout/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { RowsLoading } from '@/components/loading/RowsLoading';
import { AnswerChoice } from '@/components/practice/AnswerChoice';
import { ExerciseSummary } from '@/components/practice/ExerciseSummary';
import { SessionFrame } from '@/components/session/SessionFrame';
import { LoadFailed } from '@/components/shared/LoadFailed';
import { PageCorner } from '@/components/shell/PageCorner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isMissingRowError } from '@/lib/queryErrors';
import { toast } from 'sonner';

const BattlePlay = () => {
  const { battleId } = useParams<{ battleId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: battle, isLoading, error, refetch } = useBattle(battleId);
  const submitChallenger = useSubmitChallengerScore();
  const submitOpponent = useSubmitOpponentScore();

  // Game state
  const [gameState, setGameState] = useState<'ready' | 'playing' | 'finished'>('ready');
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [score, setScore] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(60);
  const [totalTimeMs, setTotalTimeMs] = useState(0);
  /** The score did not reach the server. It is still here, so it can be sent again. */
  const [sendFailed, setSendFailed] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval>>();
  // Refs mirror score/startTime so finishGame reads live values even when it is
  // invoked from the timer's interval closure (captured once at game start).
  // Without this the timeout path always submitted score 0.
  const scoreRef = useRef(0);
  const startTimeRef = useRef(0);
  const finishedRef = useRef(false);

  const isChallenger = battle?.challenger_id === user?.id;
  const questions: BattleQuestion[] = battle?.questions || [];
  const question = questions[currentQuestion];

  // Timer effect
  useEffect(() => {
    if (gameState === 'playing' && timeRemaining > 0) {
      timerRef.current = setInterval(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            // Time's up!
            clearInterval(timerRef.current);
            finishGame();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => clearInterval(timerRef.current);
  }, [gameState]);

  const startGame = () => {
    finishedRef.current = false;
    scoreRef.current = 0;
    startTimeRef.current = Date.now();
    setGameState('playing');
    setCurrentQuestion(0);
    setScore(0);
    setTimeRemaining(battle?.time_limit_seconds || 60);
  };

  const submitScore = useCallback(async (finalScore: number, timeMs: number) => {
    if (!battleId) return;
    setSendFailed(false);
    try {
      const submit = isChallenger ? submitChallenger : submitOpponent;
      await submit.mutateAsync({ battleId, score: finalScore, timeMs });
      toast.success('أُرسلت نتيجتك!');
    } catch (err) {
      console.warn('Could not submit the battle score', err);
      setSendFailed(true);
    }
  }, [battleId, isChallenger, submitChallenger, submitOpponent]);

  const finishGame = useCallback(async () => {
    // Idempotency guard: the timer and the last-question path can both fire.
    if (finishedRef.current) return;
    finishedRef.current = true;

    setGameState('finished');
    clearInterval(timerRef.current);
    const elapsed = Date.now() - startTimeRef.current;
    setTotalTimeMs(elapsed);
    await submitScore(scoreRef.current, elapsed);
  }, [submitScore]);

  const handleAnswer = (answerIndex: number) => {
    if (showResult) return;

    setSelectedAnswer(answerIndex);
    setShowResult(true);

    const isCorrect = answerIndex === question.correct_index;
    if (isCorrect) {
      // Update the ref synchronously so a finishGame fired from the final
      // question (or the timer) counts this answer instead of missing it.
      scoreRef.current += 1;
      setScore(scoreRef.current);
    }

    // Move to next question after brief delay
    setTimeout(() => {
      if (currentQuestion + 1 >= questions.length) {
        finishGame();
      } else {
        setCurrentQuestion((prev) => prev + 1);
        setSelectedAnswer(null);
        setShowResult(false);
      }
    }, 800);
  };

  const corner = <div className="mb-3 empty:hidden"><PageCorner /></div>;
  const toBattles = <Button onClick={() => navigate('/battles')}>العودة إلى المعارك</Button>;

  if (isLoading) {
    return <AppShell>{corner}<RowsLoading rows={3} /></AppShell>;
  }

  if (!battle) {
    return (
      <AppShell>
        {corner}
        {error && !isMissingRowError(error) ? (
          <LoadFailed title="تعذّر تحميل المعركة" onRetry={() => void refetch()} />
        ) : (
          <EmptyState title="لم نعثر على المعركة" action={toBattles} />
        )}
      </AppShell>
    );
  }

  // Check if user can play
  const canPlay = isChallenger
    ? battle.challenger_score === null
    : battle.status === 'pending' && battle.challenger_score !== null;

  if (!canPlay && gameState === 'ready') {
    return (
      <AppShell>
        {corner}
        <PageHeader section="المعارك" title="لعبت هذه المعركة" word="Battle" />
        <p className="text-[15px] leading-7 text-muted-foreground">
          {battle.status === 'completed'
            ? 'انتهت هذه المعركة.'
            : isChallenger
              ? 'بانتظار خصمك ليلعب.'
              : 'بانتظار المتحدي ليلعب أولاً.'}
        </p>
        <div className="mt-6">{toBattles}</div>
      </AppShell>
    );
  }

  // Ready screen
  if (gameState === 'ready') {
    return (
      <AppShell>
        {corner}
        <PageHeader
          section="المعارك"
          title="معركة مفردات"
          word="Battle"
          subtitle="أجب عن الأسئلة بأسرع ما يمكنك!"
        />
        <StatBand
          stats={[
            { value: battle.question_count, label: 'أسئلة' },
            { value: battle.time_limit_seconds, label: 'ثانية' },
            ...(!isChallenger && battle.challenger_score !== null
              ? [{ value: `${battle.challenger_score}/${battle.question_count}`, label: 'نتيجة خصمك' }]
              : []),
          ]}
        />
        <Button size="lg" className="mt-6 w-full" onClick={startGame}>ابدأ المعركة!</Button>
      </AppShell>
    );
  }

  // Finished screen
  if (gameState === 'finished') {
    const isWinner = battle.winner_id === user?.id;
    const isDraw = battle.winner_id === null && battle.status === 'completed';
    const mine = isChallenger ? battle.challenger_score : battle.opponent_score;
    const theirs = isChallenger ? battle.opponent_score : battle.challenger_score;

    return (
      <AppShell>
        <ExerciseSummary
          title={
            battle.status === 'completed'
              ? isWinner ? 'فزت!' : isDraw ? 'تعادل!' : 'محاولة طيبة!'
              : sendFailed ? 'انتهت المعركة' : 'أُرسلت نتيجتك!'
          }
          figure={`${score}/${questions.length}`}
          caption={`أنهيتها في ${(totalTimeMs / 1000).toFixed(1)} ثانية`}
          note={battle.status === 'pending' && isChallenger && !sendFailed ? 'بانتظار خصمك ليلعب.' : undefined}
          actions={
            <>
              <Button variant="outline" onClick={() => navigate('/battles')}>كل المعارك</Button>
              <Button onClick={() => navigate('/friends')}>تحدٍّ جديد</Button>
            </>
          }
        >
          {sendFailed && (
            <div role="alert" className="border-y border-border py-4">
              <p className="text-[15px] font-semibold leading-7">لم تصل نتيجتك</p>
              <p className="text-sm leading-6 text-muted-foreground">نتيجتك محفوظة في هذه الصفحة. لا تغلقها قبل أن تصل.</p>
              <Button className="mt-3" onClick={() => void submitScore(scoreRef.current, totalTimeMs)}>
                أرسلها مرة أخرى
              </Button>
            </div>
          )}
          {battle.status === 'completed' && (
            <dl className="grid grid-cols-2 border-y border-border py-3 text-center">
              <div className="flex flex-col-reverse">
                <dt className="text-[13px] leading-5 text-muted-foreground">أنت</dt>
                <dd dir="ltr" className="font-display text-2xl font-bold leading-8 tabular-nums">{mine}/{questions.length}</dd>
              </div>
              <div className="flex flex-col-reverse border-s border-border">
                <dt className="text-[13px] leading-5 text-muted-foreground">الخصم</dt>
                <dd dir="ltr" className="font-display text-2xl font-bold leading-8 tabular-nums">{theirs}/{questions.length}</dd>
              </div>
            </dl>
          )}
        </ExerciseSummary>
      </AppShell>
    );
  }

  // Playing screen
  return (
    <AppShell>
      <SessionFrame
        onExit={() => navigate('/battles')}
        position={currentQuestion + 1}
        total={questions.length}
        meta={`${currentQuestion + 1}/${questions.length} · النتيجة: ${score}`}
        trailing={
          <span
            role="timer"
            aria-label={`الوقت المتبقي: ${timeRemaining} ثانية`}
            className={cn(
              'grid h-11 min-w-14 place-items-center rounded-full px-3 font-display text-lg font-bold tabular-nums',
              timeRemaining <= 10 ? 'bg-destructive text-destructive-foreground' : 'bg-card',
            )}
          >
            {timeRemaining}
          </span>
        }
      >
        {question && (
          <>
            <p className="text-center text-[13px] leading-5 text-muted-foreground">كيف تقولها بالإنجليزية؟</p>
            <p dir="rtl" lang="ar" data-no-translate className="mt-1 text-center font-arabic text-[38px] font-semibold leading-[56px]">
              {question.word_arabic}
            </p>
            <div className="mt-6 space-y-2">
              {question.choices.map((choice, idx) => (
                <AnswerChoice
                  key={idx}
                  answered={showResult}
                  isAnswer={idx === question.correct_index}
                  isPicked={selectedAnswer === idx}
                  onPick={() => handleAnswer(idx)}
                >
                  {choice}
                </AnswerChoice>
              ))}
            </div>
          </>
        )}
      </SessionFrame>
    </AppShell>
  );
};

export default BattlePlay;
