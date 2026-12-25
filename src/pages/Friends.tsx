import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Flame, Loader2, Search, Swords, User, UserMinus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { VideoRow } from "@/components/discover/VideoCards";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { ProgressSection } from "@/components/progress/ProgressSection";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import {
  useAcceptChallenge,
  useCreateChallenge,
  useDeclineChallenge,
  useFollowUser,
  useFriendsActivity,
  useMyChallenges,
  useSearchUsers,
  useUnfollowUser,
  type Challenge,
  type FriendWithProfile,
} from "@/hooks/useSocial";
import { useLikedVideos } from "@/hooks/useVideoLikes";
import { useCreateBattle } from "@/hooks/useVocabBattles";
import { PAGE_HINTS } from "@/lib/pageHints";
import { arCount, AR } from "@/lib/strings";
import { sortRaces, type RaceEnd } from "@/lib/xpRace";
import { cn } from "@/lib/utils";

const UNNAMED = "مجهول";
const daysText = (n: number) => AR.streak.days(n);

function Face({ url }: { url: string | null }) {
  return (
    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
      {url ? (
        <img src={url} alt="" loading="lazy" width={48} height={48} className="h-full w-full object-cover" />
      ) : (
        <User className="h-6 w-6 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
}

/** What a friend liked, asked for only when it is opened: one read a friend, not one read a row. */
function LikedVideos({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const { data, isPending, isError, error, refetch } = useLikedVideos(userId);

  if (isPending) return <LoadingPanel variant="inline" />;
  if (isError && !data) return <QueryErrorState size="inline" error={error} onRetry={() => void refetch()} />;
  if (!data || data.length === 0) return <p className="py-3 text-sm leading-6 text-muted-foreground">لا فيديوهات بعد</p>;
  return (
    <div>
      {data.slice(0, 3).map((video) => (
        <VideoRow key={video.id} beside item={{ video }} onOpen={(id) => navigate(`/discover/${id}`)} />
      ))}
    </div>
  );
}

function FriendRow({ friend, onChallenge }: { friend: FriendWithProfile; onChallenge: (friend: FriendWithProfile) => void }) {
  const follow = useFollowUser();
  const unfollow = useUnfollowUser();
  const [likesOpen, setLikesOpen] = useState(false);
  const name = friend.display_name?.trim();
  const pending = follow.isPending || unfollow.isPending;

  const toggle = async () => {
    try {
      if (friend.is_following) {
        await unfollow.mutateAsync(friend.user_id);
        toast.success("ألغيت المتابعة");
      } else {
        await follow.mutateAsync(friend.user_id);
        toast.success("تتابعه الآن!");
      }
    } catch {
      toast.error("تعذّر تحديث المتابعة");
    }
  };

  return (
    <li className="border-b border-border py-4 last:border-0">
      <div className="flex items-center gap-3">
        <Face url={friend.avatar_url} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-6">{name ? <bdi data-no-translate>{name}</bdi> : UNNAMED}</p>
          <p className="flex items-center gap-2 text-[13px] leading-5 text-muted-foreground">
            <span>{`المستوى ${friend.level}`}</span>
            {friend.current_streak > 0 && (
              <span className="inline-flex items-center gap-0.5" title={AR.today.streakAlive(daysText(friend.current_streak))}>
                <Flame className="h-3.5 w-3.5" aria-hidden />
                {friend.current_streak}
              </span>
            )}
          </p>
        </div>
        <div className="shrink-0 text-end">
          <p className="font-display text-xl font-bold leading-7 tabular-nums">{friend.xp_this_week}</p>
          <p className="text-xs leading-5 text-muted-foreground">نقاط هذا الأسبوع</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant={friend.is_following ? "outline" : "default"} className="min-h-11 gap-1.5" onClick={() => void toggle()} disabled={pending}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : friend.is_following ? (
            <UserMinus className="h-4 w-4" aria-hidden />
          ) : (
            <UserPlus className="h-4 w-4" aria-hidden />
          )}
          {friend.is_following ? "إلغاء المتابعة" : "متابعة"}
        </Button>
        {friend.is_following && (
          <>
            <Button variant="outline" className="min-h-11 gap-1.5" onClick={() => onChallenge(friend)}>
              <Swords className="h-4 w-4" aria-hidden />
              تحدَّه
            </Button>
            <Button variant="ghost" className="min-h-11" aria-expanded={likesOpen} onClick={() => setLikesOpen((open) => !open)}>
              فيديوهات أعجبته
            </Button>
          </>
        )}
      </div>
      {likesOpen && friend.is_following && (
        <div className="mt-2">
          <LikedVideos userId={friend.user_id} />
        </div>
      )}
    </li>
  );
}

function RaceBar({ label, value, target, mine }: { label: string; value: number; target: number; mine?: boolean }) {
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm leading-6">
        <span className={cn("truncate", mine && "font-semibold")}>{label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{`${value} من ${target}`}</span>
      </div>
      <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", mine ? "bg-foreground" : "bg-foreground/45")}
          style={{ width: `${Math.min(100, target > 0 ? (value / target) * 100 : 0)}%` }}
        />
      </div>
    </div>
  );
}

function ChallengeRow({ challenge, userId, friends, end }: { challenge: Challenge; userId: string; friends: FriendWithProfile[]; end?: RaceEnd }) {
  const accept = useAcceptChallenge();
  const decline = useDeclineChallenge();
  const sent = challenge.challenger_id === userId;
  const opponentId = sent ? challenge.challenged_id : challenge.challenger_id;
  const opponent = friends.find((friend) => friend.user_id === opponentId)?.display_name?.trim() || "متعلّم آخر";
  const waiting = challenge.status === "pending" && sent;
  const incoming = challenge.status === "pending" && !sent;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.expires_at).getTime() - Date.now()) / 86_400_000));
  const busy = accept.isPending || decline.isPending;

  const answer = async (yes: boolean) => {
    try {
      await (yes ? accept : decline).mutateAsync(challenge.id);
      if (yes) toast.success("قبلت التحدي!");
      else toast("رفضت التحدي");
    } catch {
      toast.error(yes ? "تعذّر قبول التحدي" : "تعذّر رفض التحدي");
    }
  };

  return (
    <li className="border-b border-border py-4 last:border-0">
      <p className="font-semibold leading-7">{incoming ? `${opponent} يتحدّاك` : `أنت و${opponent}`}</p>
      <p className="text-[13px] leading-5 text-muted-foreground">
        {end === "won"
          ? "فزت بالسباق!"
          : end === "lost"
            ? `فاز ${opponent} بالسباق`
            : end === "timeout"
              ? "انتهى الوقت قبل أن يصل أحد إلى الهدف"
              : waiting
                ? `أول من يجمع ${challenge.target_xp} نقطة يفوز. ننتظر رد ${opponent}.`
                : incoming
                  ? `أول من يجمع ${challenge.target_xp} نقطة خلال ${daysText(challenge.duration_days)} يفوز. يبدأ العدّ عندما تقبل.`
                  : `أول من يجمع ${challenge.target_xp} نقطة يفوز. الوقت الباقي: ${daysText(daysLeft)}`}
      </p>
      {incoming ? (
        <div className="mt-3 flex gap-2">
          <Button className="min-h-11" onClick={() => void answer(true)} disabled={busy}>قبول</Button>
          <Button variant="outline" className="min-h-11" onClick={() => void answer(false)} disabled={busy}>رفض</Button>
        </div>
      ) : waiting ? null : (
        <div className="mt-3 space-y-3">
          <RaceBar mine label="أنت" value={sent ? challenge.challenger_progress : challenge.challenged_progress} target={challenge.target_xp} />
          <RaceBar label={opponent} value={sent ? challenge.challenged_progress : challenge.challenger_progress} target={challenge.target_xp} />
        </div>
      )}
    </li>
  );
}

function Choice<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-sm font-semibold leading-6">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-11 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              option.value === value ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChallengeDialogBody({ friend, onClose }: { friend: FriendWithProfile; onClose: () => void }) {
  const navigate = useNavigate();
  const [kind, setKind] = useState<"vocab" | "xp">("vocab");
  const [targetXp, setTargetXp] = useState(100);
  const [durationDays, setDurationDays] = useState(7);
  const createChallenge = useCreateChallenge();
  const createBattle = useCreateBattle();
  const pending = createChallenge.isPending || createBattle.isPending;

  const send = async () => {
    try {
      if (kind === "vocab") {
        const battle = await createBattle.mutateAsync({ opponentId: friend.user_id, questionCount: 10, timeLimitSeconds: 60 });
        toast.success("أُنشئت معركة المفردات! العب دورك الآن.");
        onClose();
        navigate(`/battles/${battle.id}`);
      } else {
        await createChallenge.mutateAsync({ challengedId: friend.user_id, targetXp, durationDays });
        toast.success("أُرسل التحدي!");
        onClose();
      }
    } catch {
      toast.error("تعذّر إرسال التحدي");
    }
  };

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{`تحدَّ ${friend.display_name?.trim() || "صديقك"}`}</DialogTitle>
        <DialogDescription>
          {kind === "vocab"
            ? "10 أسئلة في 60 ثانية. تلعب أنت أولاً، ثم يأتي دوره. صاحب أعلى نتيجة يفوز."
            : `أول من يجمع ${targetXp} نقطة خلال ${daysText(durationDays)} يفوز.`}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-5 pt-2">
        <Choice<"vocab" | "xp">
          label="نوع التحدي"
          value={kind}
          onChange={setKind}
          options={[
            { value: "vocab", label: "معركة مفردات" },
            { value: "xp", label: "سباق النقاط" },
          ]}
        />
        {kind === "xp" && (
          <>
            <Choice<number> label="النقاط المستهدفة" value={targetXp} onChange={setTargetXp} options={[50, 100, 200, 500].map((n) => ({ value: n, label: String(n) }))} />
            <Choice<number> label="المدة" value={durationDays} onChange={setDurationDays} options={[3, 7, 14].map((n) => ({ value: n, label: daysText(n) }))} />
          </>
        )}
        <Button onClick={() => void send()} className="min-h-11 w-full gap-2" disabled={pending}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {kind === "vocab" ? "ابدأ معركة المفردات" : "أرسل تحدي النقاط"}
        </Button>
      </div>
    </DialogContent>
  );
}

/** The people a learner follows, how their week is going, and a way to challenge them. */
const Friends = () => {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [target, setTarget] = useState<FriendWithProfile | null>(null);
  const friendsQuery = useFriendsActivity();
  const search = useSearchUsers(searchTerm);
  const challenges = useMyChallenges();

  const friends = friendsQuery.data ?? [];
  const { incoming, waiting, running, finished } = sortRaces(challenges.data ?? [], user?.id ?? "");
  const current = [...running, ...waiting];
  const searching = searchTerm.trim().length >= 2;
  const list = (rows: FriendWithProfile[]) => (
    <ul className="-mt-1">{rows.map((friend) => <FriendRow key={friend.user_id} friend={friend} onChallenge={setTarget} />)}</ul>
  );
  const hasChallenges = incoming.length > 0 || current.length > 0 || finished.length > 0 || (challenges.isError && !challenges.data);

  return (
    <AppShell wide>
      <PageHeader
        title="الأصدقاء"
        word="Friends"
        section={
          <Link to="/me" className="-my-3 inline-flex min-h-11 min-w-11 items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
            <ChevronBack className="h-3.5 w-3.5" aria-hidden />
            أنا
          </Link>
        }
        subtitle="تابع متعلمين آخرين وتحدَّهم"
        hint={PAGE_HINTS["friends"]}
      />

      <div className={cn("grid items-start gap-x-12 gap-y-9", hasChallenges && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]")}>
        {hasChallenges && (
          <div className="space-y-9 lg:order-2">
            {challenges.isError && !challenges.data && (
              <QueryErrorState size="inline" error={challenges.error} onRetry={() => void challenges.refetch()} title="تعذّر تحميل تحدياتك" />
            )}
            {incoming.length > 0 && (
              <ProgressSection title="تحديات واردة">
                <ul className="-mt-3">{incoming.map((c) => <ChallengeRow key={c.id} challenge={c} userId={user!.id} friends={friends} />)}</ul>
              </ProgressSection>
            )}
            {current.length > 0 && (
              <ProgressSection title="تحديات جارية">
                <ul className="-mt-3">{current.map((c) => <ChallengeRow key={c.id} challenge={c} userId={user!.id} friends={friends} />)}</ul>
              </ProgressSection>
            )}
            {finished.length > 0 && (
              <ProgressSection title="تحديات انتهت">
                <ul className="-mt-3">{finished.map(({ race, end }) => <ChallengeRow key={race.id} challenge={race} end={end} userId={user!.id} friends={friends} />)}</ul>
              </ProgressSection>
            )}
          </div>
        )}

        <div className="min-w-0">
          <div className="relative mb-6">
            <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              aria-label="ابحث عن مستخدمين بالاسم"
              placeholder="ابحث عن مستخدمين بالاسم..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-12 ps-11 text-base"
            />
          </div>

          {searching ? (
            <ProgressSection title="نتائج البحث">
              {search.isError && !search.data ? (
                <QueryErrorState size="inline" error={search.error} onRetry={() => void search.refetch()} title="تعذّر البحث" />
              ) : search.isLoading ? (
                <LoadingPanel variant="inline" />
              ) : search.data && search.data.length > 0 ? (
                list(search.data)
              ) : (
                <p className="py-4 text-sm leading-6 text-muted-foreground">
                  <span>لم نجد مستخدمين</span>. <span>يظهر في البحث من اختار أن يظهر في لوحة الصدارة.</span>
                </p>
              )}
            </ProgressSection>
          ) : friendsQuery.isPending ? (
            <LoadingPanel variant="page" />
          ) : friendsQuery.isError && !friendsQuery.data ? (
            <QueryErrorState error={friendsQuery.error} onRetry={() => void friendsQuery.refetch()} title="تعذّر تحميل أصدقائك" />
          ) : friends.length > 0 ? (
            <ProgressSection
              title="تتابعهم"
              action={
                <span className="text-[13px] leading-6 text-muted-foreground">
                  {arCount(friends.length, { one: "متعلّم واحد", two: "متعلّمان", few: "متعلّمين", many: "متعلّماً" })}
                </span>
              }
            >
              {list(friends)}
            </ProgressSection>
          ) : (
            <EmptyState icon={Users} title="لا تتابع أحداً بعد" body="اكتب اسم متعلّم في خانة البحث، ثم اضغط متابعة لترى أسبوعه هنا." />
          )}
        </div>
      </div>

      <Dialog open={!!target} onOpenChange={(open) => !open && setTarget(null)}>
        {target && <ChallengeDialogBody friend={target} onClose={() => setTarget(null)} />}
      </Dialog>
    </AppShell>
  );
};

export default Friends;
