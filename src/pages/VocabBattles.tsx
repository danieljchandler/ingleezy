import { useNavigate } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { BandTile } from '@/components/caption/BandTile';
import { EmptyState } from '@/components/layout/EmptyState';
import { InfoHint } from '@/components/InfoHint';
import { RowsLoading } from '@/components/loading/RowsLoading';
import { LoadFailed } from '@/components/shared/LoadFailed';
import { ChevronOpen } from '@/components/shared/DirectionalIcon';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useMyBattles, usePendingBattles, type VocabBattle } from '@/hooks/useVocabBattles';
import { PAGE_HINTS } from '@/lib/pageHints';
import { shortDay } from '@/lib/shortDay';
import { arCount } from '@/lib/strings';
import { cn } from '@/lib/utils';

const Heading = () => (
  <h2 className="flex items-center gap-2 font-sans text-lg font-semibold leading-7">
    معارك المفردات <InfoHint {...PAGE_HINTS["vocab-battles"]} />
  </h2>
);

const VocabBattles = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { data: battles, isLoading, isError, refetch } = useMyBattles();
  const { data: pendingBattles } = usePendingBattles();

  if (authLoading) return <RowsLoading rows={3} />;

  if (!user) {
    return (
      <section>
        <Heading />
        <EmptyState
          title="تحدَّ أصدقاءك"
          body="سجّل الدخول لتتحدى أصدقاءك في معارك المفردات"
          action={<Button onClick={() => navigate('/auth')}>تسجيل الدخول</Button>}
        />
      </section>
    );
  }

  const pendingForMe = pendingBattles || [];
  const myBattles = battles || [];

  // Sort: pending challenges first, then by date
  const sortedBattles = [...myBattles].sort((a, b) => {
    const aIsPending = a.status === 'pending' && a.opponent_id === user.id;
    const bIsPending = b.status === 'pending' && b.opponent_id === user.id;
    if (aIsPending && !bIsPending) return -1;
    if (!aIsPending && bIsPending) return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const getBattleStatus = (battle: VocabBattle) => {
    const isChallenger = battle.challenger_id === user.id;

    if (battle.status === 'completed') {
      if (battle.winner_id === user.id) return { text: 'فزت!', color: 'text-success' };
      if (battle.winner_id === null) return { text: 'تعادل', color: 'text-foreground' };
      return { text: 'خسرت', color: 'text-destructive' };
    }

    if (battle.status === 'pending') {
      if (isChallenger) {
        return battle.challenger_score !== null
          ? { text: 'بانتظار الخصم', color: 'text-muted-foreground' }
          : { text: 'العب دورك', color: 'text-accent-ink' };
      } else {
        return { text: 'دورك للعب!', color: 'text-accent-ink' };
      }
    }

    return { text: 'جارية', color: 'text-muted-foreground' };
  };

  const canPlay = (battle: VocabBattle) => {
    const isChallenger = battle.challenger_id === user.id;
    if (battle.status === 'completed') return false;

    if (isChallenger) {
      return battle.challenger_score === null;
    } else {
      return battle.status === 'pending' && battle.challenger_score !== null;
    }
  };

  return (
    <section>
      <Heading />
      <div className="mt-3 grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <BandTile
          title="تحدَّ صديقاً"
          subtitle="الأسئلة نفسها لكما، والفائز من يجيب أكثر"
          word="Battle"
          onClick={() => navigate('/friends')}
        />
        <div>
          {pendingForMe.length > 0 && (
            <p className="border-b border-foreground/70 pb-1.5 text-[15px] font-semibold leading-7">
              {arCount(pendingForMe.length, {
                one: 'معركة واحدة بانتظارك',
                two: 'معركتان بانتظارك',
                few: 'معارك بانتظارك',
                many: 'معركة بانتظارك',
              })}
            </p>
          )}

          {isLoading ? (
            <RowsLoading rows={3} />
          ) : isError ? (
            <LoadFailed variant="inline" title="تعذّر تحميل المعارك" onRetry={() => void refetch()} />
          ) : sortedBattles.length > 0 ? (
            <ul aria-label="معاركك">
              {sortedBattles.map((battle) => {
                const status = getBattleStatus(battle);
                const playable = canPlay(battle);
                const isChallenger = battle.challenger_id === user.id;
                const won = battle.status === 'completed' && battle.winner_id === user.id;
                return (
                  <li key={battle.id}>
                    <button
                      type="button"
                      onClick={() => playable && navigate(`/battles/${battle.id}`)}
                      disabled={!playable}
                      className="flex min-h-[68px] w-full items-center gap-3 border-b border-border py-3 text-start transition-colors enabled:hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0 flex-1">
                        <span className={cn('block text-[15px] font-semibold leading-6', status.color)}>{status.text}</span>
                        <span className="flex flex-wrap gap-x-3 text-[13px] leading-5 text-muted-foreground">
                          <span>{isChallenger ? 'تحديت' : 'تحداك'}</span>
                          <span>{shortDay(battle.created_at)}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end text-[13px] leading-5 tabular-nums text-muted-foreground">
                        {battle.challenger_score !== null && (
                          <span>{isChallenger ? 'أنت' : 'الخصم'}: {battle.challenger_score}/{battle.question_count}</span>
                        )}
                        {battle.opponent_score !== null && (
                          <span>{!isChallenger ? 'أنت' : 'الخصم'}: {battle.opponent_score}/{battle.question_count}</span>
                        )}
                      </span>
                      {playable && <ChevronOpen className="h-5 w-5 shrink-0" aria-hidden />}
                      {won && <Trophy className="h-5 w-5 shrink-0 text-success" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              variant="inline"
              title="لا معارك بعد"
              body="اختر صديقاً، والعب دورك، ثم انتظر دوره."
              action={<Button onClick={() => navigate('/friends')}>ابحث عن أصدقاء للمنافسة</Button>}
            />
          )}
        </div>
      </div>
    </section>
  );
};

export default VocabBattles;
