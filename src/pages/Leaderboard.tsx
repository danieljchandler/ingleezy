import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Building2, Loader2, Settings, Trophy, User } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import {
  useAllTimeLeaderboard,
  useInstitutions,
  useMyProfile,
  useMyRank,
  useUpdateProfile,
  useWeeklyLeaderboard,
  type LeaderboardEntry,
} from "@/hooks/useLeaderboard";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";

type Tab = "weekly" | "all-time";

const LeaderboardRow = ({
  entry,
  isCurrentUser,
  tab,
}: {
  entry: LeaderboardEntry;
  isCurrentUser: boolean;
  /** Which board this row is in — it decides which XP the row is about. */
  tab: Tab;
}) => {
  const name = entry.display_name || "مجهول";
  return (
    <li
      aria-current={isCurrentUser ? "true" : undefined}
      className={cn("flex min-h-[68px] items-center gap-3 border-b border-border py-2.5 last:border-0", isCurrentUser && "-mx-3 rounded-2xl border-0 bg-card px-3")}
    >
      <span
        className={cn(
          "w-9 shrink-0 text-center font-display font-bold tabular-nums",
          entry.rank <= 3 ? "text-2xl leading-8" : "text-base leading-6 text-muted-foreground",
        )}
      >
        {entry.rank}
      </span>
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
        {entry.avatar_url ? (
          <img src={entry.avatar_url} alt={`صورة ${name}`} loading="lazy" width={40} height={40} className="h-full w-full object-cover" />
        ) : (
          <User className="h-5 w-5 text-muted-foreground" aria-hidden />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold leading-6">
          {entry.display_name && entry.display_name !== "مجهول" ? <bdi data-no-translate>{entry.display_name}</bdi> : name}
          {isCurrentUser && <span className="ms-1.5 text-xs text-muted-foreground">(أنت)</span>}
        </p>
        <p className="flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
          <span className="shrink-0">{`المستوى ${entry.level}`}</span>
          {entry.show_institution && entry.institution_name && (
            <span className="flex min-w-0 items-center gap-1">
              <Building2 className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate" data-no-translate>{entry.institution_name}</span>
              {entry.institution_verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-label="مؤسسة موثّقة" />}
            </span>
          )}
        </p>
      </div>
      {/* The number the board is sorted by, and the label that says which one it is. */}
      <div className="shrink-0 text-end">
        <p className="font-display text-xl font-bold leading-7 tabular-nums">
          {(tab === "weekly" ? entry.xp_this_week : entry.total_xp).toLocaleString("en-US")}
        </p>
        <p className="text-xs leading-5 text-muted-foreground">{tab === "weekly" ? "نقاط هذا الأسبوع" : "كل النقاط"}</p>
      </div>
    </li>
  );
};

const ProfileEditDialog = () => {
  const { data: profile, isError, error, refetch } = useMyProfile();
  const { data: institutions } = useInstitutions();
  const updateProfile = useUpdateProfile();
  const [displayName, setDisplayName] = useState("");
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(true);
  const [institutionId, setInstitutionId] = useState<string>("none");
  const [customInstitution, setCustomInstitution] = useState("");
  const [showInstitution, setShowInstitution] = useState(true);
  const [open, setOpen] = useState(false);

  /**
   * Seed the form from the profile — in an effect, so it also catches a
   * profile that lands *after* the dialog is already open.
   *
   * This used to happen inline in `handleOpen`, guarded by `if (isOpen &&
   * profile)` with no else branch and nothing to catch up afterwards. Open the
   * dialog before the query resolved and every field showed its `useState`
   * default: empty name, leaderboard switch on, no institution. Those defaults
   * are not a preview — Save writes them. A learner who opened the dialog
   * quickly lost their display name and was put back on a leaderboard they had
   * deliberately left, having touched neither control.
   */
  useEffect(() => {
    if (!open || !profile) return;
    setDisplayName(profile.display_name || "");
    setShowOnLeaderboard(profile.show_on_leaderboard);
    setInstitutionId(profile.institution_id || "none");
    setCustomInstitution(profile.custom_institution || "");
    setShowInstitution(profile.show_institution);
  }, [open, profile]);

  const handleSave = async () => {
    try {
      await updateProfile.mutateAsync({
        display_name: displayName.trim() || null,
        show_on_leaderboard: showOnLeaderboard,
        institution_id: institutionId === "none" ? null : institutionId === "other" ? null : institutionId,
        custom_institution: institutionId === "other" ? customInstitution.trim() || null : null,
        show_institution: showInstitution,
      });
      toast.success("تم تحديث الملف الشخصي!");
      setOpen(false);
    } catch {
      toast.error("تعذّر تحديث الملف الشخصي");
    }
  };

  const hasInstitution = institutionId !== "none";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="min-h-11 gap-1.5">
          <Settings className="h-4 w-4" aria-hidden />
          كيف تظهر
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>كيف تظهر للآخرين</DialogTitle>
          <DialogDescription>الاسم والصورة والمؤسسة يراها المتعلّمون الآخرون في لوحة الصدارة وفي بحث الأصدقاء.</DialogDescription>
        </DialogHeader>
        {isError && !profile && <QueryErrorState size="inline" error={error} onRetry={() => void refetch()} />}
        <div className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="displayName">الاسم الظاهر</Label>
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="اسمك في لوحة الصدارة"
              maxLength={50}
            />
          </div>

          {/* Institution Selection */}
          <div className="space-y-2">
            <Label htmlFor="institution">المؤسسة أو المدرسة</Label>
            <Select value={institutionId} onValueChange={setInstitutionId}>
              <SelectTrigger id="institution">
                <SelectValue placeholder="اختر مؤسستك" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">بدون</SelectItem>
                {institutions?.map((inst) => (
                  <SelectItem key={inst.id} value={inst.id}>
                    <span className="flex items-center gap-1.5">
                      <span data-no-translate>{inst.name}</span>
                      {inst.verified && <BadgeCheck className="h-3.5 w-3.5 text-primary inline" />}
                    </span>
                  </SelectItem>
                ))}
                <SelectItem value="other">أخرى (اكتب اسمها)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {institutionId === "other" && (
            <div className="space-y-2">
              <Label htmlFor="customInstitution">اسم المؤسسة</Label>
              <Input
                id="customInstitution"
                value={customInstitution}
                onChange={(e) => setCustomInstitution(e.target.value)}
                placeholder="مثلاً: جامعة الملك سعود"
              />
            </div>
          )}

          {hasInstitution && (
            <div className="flex items-center justify-between">
              <Label htmlFor="showInstitution">أظهر المؤسسة في ملفي</Label>
              <Switch
                id="showInstitution"
                checked={showInstitution}
                onCheckedChange={setShowInstitution}
              />
            </div>
          )}

          <div className="flex items-center justify-between">
            <Label htmlFor="showOnLeaderboard">أظهرني في لوحة الصدارة</Label>
            <Switch
              id="showOnLeaderboard"
              checked={showOnLeaderboard}
              onCheckedChange={setShowOnLeaderboard}
            />
          </div>

          <Button
            onClick={handleSave}
            className="min-h-11 w-full"
            // Gated on the profile itself rather than on `isLoading`: if the
            // query fails outright, `isLoading` goes false with nothing to
            // seed from, and saving would write the defaults over real
            // settings — the same damage by a different route.
            disabled={updateProfile.isPending || !profile}
          >
            {updateProfile.isPending && (
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
            )}
            احفظ التعديلات
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

const TABS: { id: Tab; label: string }[] = [
  { id: "weekly", label: "هذا الأسبوع" },
  { id: "all-time", label: "كل الأوقات" },
];

const Leaderboard = () => {
  const { user, isAuthenticated } = useAuth();
  const [tab, setTab] = useState<Tab>("weekly");
  const weekly = useWeeklyLeaderboard();
  const allTime = useAllTimeLeaderboard();
  const { data: myRank } = useMyRank();

  const board = tab === "weekly" ? weekly : allTime;
  const rank = tab === "weekly" ? myRank?.weeklyRank : myRank?.allTimeRank;

  return (
    <AppShell>
      <PageHeader
        title="لوحة الصدارة"
        word="Ranking"
        section={
          <Link to="/me" className="-my-3 inline-flex min-h-11 min-w-11 items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
            <ChevronBack className="h-3.5 w-3.5" aria-hidden />
            أنا
          </Link>
        }
        hint={PAGE_HINTS["leaderboard"]}
        subtitle="نافس متعلمين آخرين"
        action={isAuthenticated ? <ProfileEditDialog /> : undefined}
      />

      {isAuthenticated && myRank && (
        <div className="mb-5 flex min-h-20 items-center gap-4 rounded-[28px] bg-accent px-5 py-3 text-accent-foreground">
          {rank ? (
            <>
              <p className="font-display text-[40px] font-bold leading-[48px] tabular-nums" dir="ltr">{`#${rank}`}</p>
              <div>
                <p className="font-semibold leading-7">ترتيبك</p>
                <p className="text-[13px] leading-5">{tab === "weekly" ? "بين كل المتعلّمين هذا الأسبوع" : "بين كل المتعلّمين منذ البداية"}</p>
              </div>
            </>
          ) : (
            <p className="font-semibold leading-7">{tab === "weekly" ? "لا نقاط لك هذا الأسبوع بعد. راجع أو شاهد مقطعاً وتدخل الترتيب." : "لا نقاط لك بعد. راجع أو شاهد مقطعاً وتدخل الترتيب."}</p>
          )}
        </div>
      )}

      <div role="group" aria-label="مدة الترتيب" className="mb-3 flex gap-1 rounded-2xl bg-muted p-1">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "min-h-11 flex-1 rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === id ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {board.isPending ? (
        <LoadingPanel variant="page" />
      ) : board.isError && !board.data ? (
        <QueryErrorState error={board.error} onRetry={() => void board.refetch()} title="تعذّر تحميل لوحة الصدارة" />
      ) : board.data.length > 0 ? (
        <ol>
          {board.data.map((entry) => (
            <LeaderboardRow key={entry.user_id} entry={entry} isCurrentUser={entry.user_id === user?.id} tab={tab} />
          ))}
        </ol>
      ) : (
        <EmptyState
          icon={Trophy}
          title="لا ترتيب بعد"
          body={tab === "weekly" ? "الأسبوع جديد ولم يجمع أحد نقاطاً بعد. أول مراجعة تضعك في الصدارة." : "لم يجمع أحد نقاطاً بعد."}
          action={
            isAuthenticated ? (
              <Button asChild className="min-h-11">
                <Link to="/review">راجع الآن</Link>
              </Button>
            ) : undefined
          }
        />
      )}

      {!isAuthenticated && (
        <Button asChild className="mt-6 min-h-11 w-full">
          <Link to="/auth">سجّل الدخول للانضمام إلى لوحة الصدارة</Link>
        </Button>
      )}
    </AppShell>
  );
};

export default Leaderboard;
