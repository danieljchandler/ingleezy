import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { AppShell } from '@/components/layout/AppShell';
import { PageHeader } from '@/components/layout/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { ChevronBack, ChevronOpen } from '@/components/shared/DirectionalIcon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Choice,
  Segmented,
  SettingDisclosure,
  SettingRow,
  SettingsGroup,
  SettingSwitch,
  type SettingsGroupMeta,
} from '@/components/settings/SettingsGroup';
import { SettingsGroupNav } from '@/components/settings/SettingsGroupNav';
import { HomeLayoutEditor } from '@/components/settings/HomeLayoutEditor';
import { DisplayPrefsEditor } from '@/components/settings/DisplayPrefsEditor';
import { TutorMemoryCard } from '@/components/settings/TutorMemoryCard';
import { DeleteAccountCard } from '@/components/settings/DeleteAccountCard';
import { InterfaceLanguagePicker } from '@/components/i18n/InterfaceLanguagePicker';
import { useDialect } from '@/contexts/DialectContext';
import { useExplainIn } from '@/hooks/useExplainIn';
import { useHideAskAiFab } from '@/hooks/useAskAiFab';
import { useLeechPrefs } from '@/hooks/useLeechPrefs';
import { useRootFamilyPrefs } from '@/hooks/useRootFamilyPrefs';
import { useFeatureHints } from '@/hooks/useFeatureHints';
import { useSubscription } from '@/hooks/useSubscription';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useReviewStyle } from '@/hooks/useReviewStyle';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { useFsrsCalibration } from '@/hooks/useFsrsCalibration';
import { useFsrsWeights } from '@/hooks/useFsrsWeights';
import { useFsrsFit } from '@/hooks/useFsrsFit';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { MIN_REVIEWS_TO_FIT } from '@/lib/fsrsFit';
import { PAGE_HINTS } from '@/lib/pageHints';
import { arCount } from '@/lib/strings';
import { getThemePreference, setThemePreference, type ThemePreference } from '@/lib/theme';
import { DIALECT_OPTIONS, normalizeDialectChoice, type Dialect } from '@/config';
import { getTopicCategories } from '@/data/listenTopics';
import { LEARNING_REASONS, reasonLabel, reasonIdFromLabel } from '@/data/learningReasons';

// English proficiency. IDs are stored values.
const LEVELS = [
  { id: 'beginner', label: 'مبتدئ تماماً', cefr: 'Pre-A1' },
  { id: 'basic', label: 'أساسي', cefr: 'A1' },
  { id: 'elementary', label: 'ابتدائي', cefr: 'A2' },
  { id: 'intermediate', label: 'متوسط', cefr: 'B1' },
  { id: 'advanced', label: 'متقدم', cefr: 'B2+' },
];

const GOALS = [
  { id: 'casual', label: 'خفيف', desc: '5 دقائق يومياً', reviewTarget: 20, xpTarget: 100 },
  { id: 'regular', label: 'منتظم', desc: '10 دقائق يومياً', reviewTarget: 50, xpTarget: 300 },
  { id: 'serious', label: 'جاد', desc: '20 دقيقة يومياً', reviewTarget: 100, xpTarget: 500 },
  { id: 'intensive', label: 'مكثّف', desc: '+30 دقيقة يومياً', reviewTarget: 150, xpTarget: 750 },
];

const THEMES = [
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'غامق' },
  { value: 'system', label: 'النظام' },
] as const satisfies readonly { value: ThemePreference; label: string }[];

const REVIEW_STYLES = [
  { value: 'flashcards', label: 'بطاقات' },
  { value: 'quiz', label: 'اختبار' },
] as const;

const RETENTIONS = [
  { value: 0.85, label: 'أخف' },
  { value: 0.9, label: 'قياسي' },
  { value: 0.95, label: 'مكثف' },
] as const;

const GROUPS = {
  learning: { id: 'learning', label: 'التعلّم' },
  review: { id: 'review', label: 'المراجعة' },
  look: { id: 'look', label: 'الشكل واللغة' },
  reminders: { id: 'reminders', label: 'التذكيرات' },
  account: { id: 'account', label: 'الحساب والخصوصية' },
} as const satisfies Record<string, SettingsGroupMeta>;

/** The columns `save` writes, as they are stored. */
interface ProfileRow {
  display_name: string | null;
  avatar_url: string | null;
  preferred_dialect: string | null;
  proficiency_level: string | null;
  weekly_goal: string | null;
  show_on_leaderboard: boolean | null;
  learning_reason: string | null;
  interests: string[] | null;
  contribute_audio: boolean | null;
  desired_retention: number | null;
}

/**
 * Settings: five groups, each row saying what it is set to now.
 *
 * Two kinds of setting live here. Most apply the moment they are touched. The
 * nine that live on the profile wait for a save, and a bar appears only while
 * one of them has changed, so its absence says nothing is waiting.
 */
const Settings = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, loading: authLoading, signOut } = useAuth();
  const { setDialect: applyDialect } = useDialect();
  const [explainIn, setExplainIn] = useExplainIn();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const { enabled: leechEnabled, setEnabled: setLeechEnabled } = useLeechPrefs();
  const { enabled: rootFamiliesEnabled, setEnabled: setRootFamiliesEnabled } = useRootFamilyPrefs();
  const [themePref, setThemePref] = useState<ThemePreference>(() => getThemePreference());
  const chooseTheme = (pref: ThemePreference) => {
    setThemePref(pref);
    setThemePreference(pref);
  };
  const { enabled: hintsEnabled, setEnabled: setHintsEnabled } = useFeatureHints();
  const { subscribed, tier, openCustomerPortal } = useSubscription();
  const [clearingLeeches, setClearingLeeches] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  const handleManageSubscription = async () => {
    setOpeningPortal(true);
    try {
      await openCustomerPortal();
    } catch {
      toast.error('تعذّر فتح بوابة الاشتراك', { description: 'حاول من جديد.' });
    } finally {
      setOpeningPortal(false);
    }
  };

  const clearAllLeeches = async () => {
    if (!user) return;
    setClearingLeeches(true);
    try {
      const results = await Promise.all([
        supabase
          .from('user_vocabulary')
          .update({ is_leech: false, lapses: 0, production_lapses: 0 })
          .eq('user_id', user.id),
        supabase.from('user_phrases').update({ is_leech: false, lapses: 0 }).eq('user_id', user.id),
      ]);
      const failed = results.find((result) => result.error);
      if (failed) throw failed.error;
      toast.success('أزيلت كل علامات التعثر.');
    } catch {
      toast.error('تعذّرت إزالة علامات التعثر');
    } finally {
      setClearingLeeches(false);
    }
  };
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [dialect, setDialect] = useState<Dialect>('Gulf');
  const [level, setLevel] = useState('beginner');
  const [goal, setGoal] = useState('regular');
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(true);
  const [contributeAudio, setContributeAudio] = useState(false);
  const [desiredRetention, setDesiredRetention] = useState<number>(0.9);
  // Purpose + topics. Both feed the server-side learner profile that content
  // generators read, so editing them here changes what gets generated next.
  const [reason, setReason] = useState<string | null>(null);
  const [interests, setInterests] = useState<string[]>([]);

  const push = usePushNotifications();
  const { style: reviewStyle, setStyle: setReviewStyle } = useReviewStyle();
  const { language: interfaceLanguage } = useInterfaceLanguage();
  const fsrsCalibration = useFsrsCalibration();
  const { weights: fsrsWeights, fittedAt: fsrsFittedAt, reviews: fsrsWeightReviews } = useFsrsWeights();
  const fsrsFit = useFsrsFit();

  // Same taxonomy the Listen catalog uses, scoped to the selected dialect.
  const topicCategories = getTopicCategories(dialect);

  const toggleInterest = (id: string) =>
    setInterests((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );

  /**
   * The profile fields as they are stored, to tell an edit from a value. A
   * dialect saved as a Gulf country by an old picker differs from the one the
   * page shows, so it reads as unsaved until the learner saves over it.
   */
  const [saved, setSaved] = useState<string | null>(null);
  const snapshot = (dialectValue: string) =>
    JSON.stringify([
      displayName.trim(), dialectValue, level, goal, showOnLeaderboard, contributeAudio, desiredRetention, reason,
      [...interests].sort(),
    ]);
  const current = snapshot(dialect);
  // Null until the profile has loaded: the defaults above are not edits.
  const isDirty = saved !== null && saved !== current;
  useHideAskAiFab(isDirty);
  const leaveGuard = useUnsavedChangesGuard(isDirty, navigate);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate('/auth');
  }, [authLoading, isAuthenticated, navigate]);

  // Keyed on the id: a refreshed token hands over a new `user` object, and
  // reading the profile again then would wipe edits in progress.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let gone = false;
    const load = async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('display_name, avatar_url, preferred_dialect, proficiency_level, weekly_goal, show_on_leaderboard, learning_reason, interests, contribute_audio, desired_retention')
        .eq('user_id', userId)
        .maybeSingle();
      if (gone) return;
      if (error) {
        // Never fall through to the form: its defaults would be saved over the real values.
        setLoadError(error);
        setLoading(false);
        return;
      }
      const p = data as ProfileRow | null;
      const next = {
        name: p?.display_name || '',
        dialect: normalizeDialectChoice(p?.preferred_dialect),
        level: p?.proficiency_level || 'beginner',
        goal: p?.weekly_goal || 'regular',
        show: p?.show_on_leaderboard ?? true,
        audio: p?.contribute_audio === true,
        retention:
          typeof p?.desired_retention === 'number' && p.desired_retention >= 0.7 && p.desired_retention <= 0.97
            ? p.desired_retention
            : 0.9,
        reason: reasonIdFromLabel(p?.learning_reason),
        interests: Array.isArray(p?.interests) ? p.interests : [],
      };
      setDisplayName(next.name);
      setAvatarUrl(p?.avatar_url || null);
      setDialect(next.dialect);
      setLevel(next.level);
      setGoal(next.goal);
      setShowOnLeaderboard(next.show);
      setContributeAudio(next.audio);
      setDesiredRetention(next.retention);
      setReason(next.reason);
      setInterests(next.interests);
      setSaved(
        JSON.stringify([
          next.name.trim(), p?.preferred_dialect ?? next.dialect, next.level, next.goal, next.show, next.audio,
          next.retention, next.reason, [...next.interests].sort(),
        ]),
      );
      setLoading(false);
    };
    void load();
    return () => {
      gone = true;
    };
  }, [userId, attempt]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      toast.error('اختر ملف صورة');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('يجب أن تكون الصورة أصغر من 5 ميغابايت');
      return;
    }

    setUploadingAvatar(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
      const newUrl = `${pub.publicUrl}?t=${Date.now()}`;

      const { error: updErr } = await supabase
        .from('profiles')
        .update({ avatar_url: newUrl })
        .eq('user_id', user.id);
      if (updErr) throw updErr;

      setAvatarUrl(newUrl);
      toast.success('تم تحديث صورة الملف الشخصي!');
    } catch (err) {
      console.error(err);
      toast.error('تعذّر رفع الصورة');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const queryClient = useQueryClient();

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim() || null,
          preferred_dialect: normalizeDialectChoice(dialect),
          proficiency_level: level,
          weekly_goal: goal,
          show_on_leaderboard: showOnLeaderboard,
          contribute_audio: contributeAudio,
          desired_retention: desiredRetention,
          learning_reason: reasonLabel(reason),
          interests,
        })
        .eq('user_id', user.id);

      if (error) throw error;

      // Update weekly goal targets.
      //
      // Through the RPC for the reasons given in Onboarding: the direct upsert
      // this replaces had no RLS policy to permit it and built a Sunday week
      // start where the reader builds a Monday. It was awaited without checking
      // `error`, so the toast below said the settings were saved while the
      // targets were rejected.
      const selectedGoal = GOALS.find((g) => g.id === goal);
      if (selectedGoal) {
        const { error: goalError } = await supabase.rpc('set_weekly_goal', {
          _target_reviews: selectedGoal.reviewTarget,
          _target_xp: selectedGoal.xpTarget,
        });
        if (goalError) throw goalError;
      }

      // Me and the profile show the name and picture; the leaderboard shows both.
      for (const key of ["profile", "me-display-name", "leaderboard", "weekly-goal"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      setSaved(current);
      // The rest of the app reads the dialect from context, not from the profile.
      applyDialect(normalizeDialectChoice(dialect));
      toast.success('تم حفظ الإعدادات!');
    } catch (e) {
      console.error(e);
      toast.error('تعذّر حفظ الإعدادات');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const groups = useMemo<SettingsGroupMeta[]>(
    // Reminders are hidden when this browser cannot do push or the deployment
    // has no key for it: a dead switch is worse than none.
    () => [GROUPS.learning, GROUPS.review, GROUPS.look, ...(push.isSupported ? [GROUPS.reminders] : []), GROUPS.account],
    [push.isSupported],
  );
  const retry = useCallback(() => {
    setLoadError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  const header = (
    <PageHeader
      title="الإعدادات"
      word="Settings"
      hint={PAGE_HINTS.settings}
      section={
        <Link to="/me" className="-my-3 inline-flex min-h-11 min-w-11 items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
          <ChevronBack className="h-3.5 w-3.5" aria-hidden />
          أنا
        </Link>
      }
    />
  );

  if (loadError) {
    return (
      <AppShell wide>
        {header}
        <QueryErrorState error={loadError} onRetry={retry} title="تعذّر تحميل إعداداتك" />
      </AppShell>
    );
  }

  if (authLoading || loading) {
    return (
      <AppShell wide>
        {header}
        <div role="status" aria-label="جارٍ التحميل" className="space-y-3">
          {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)}
        </div>
      </AppShell>
    );
  }

  const chosenLevel = LEVELS.find((l) => l.id === level);
  const chosenGoal = GOALS.find((g) => g.id === goal);
  const chosenReason = LEARNING_REASONS.find((r) => r.id === reason);

  return (
    <AppShell wide>
      {header}
      <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
        <SettingsGroupNav groups={groups} className="mb-6 lg:mb-0" />

        <div className="space-y-10">
          <SettingsGroup group={GROUPS.learning}>
            <SettingDisclosure
              title="لهجتك"
              value={DIALECT_OPTIONS.find((d) => d.id === dialect)?.labelAr}
              help="نشرح لك الإنجليزية بهذه اللهجة."
            >
              <div className="grid gap-2 sm:grid-cols-3">
                {DIALECT_OPTIONS.map((d) => (
                  <Choice key={d.id} label={d.labelAr} mark={d.flag} selected={dialect === d.id} onClick={() => setDialect(d.id)} />
                ))}
              </div>
            </SettingDisclosure>

            <SettingDisclosure title="شرح الدروس ومعاني الكلمات" value={explainIn === 'fusha' ? 'بالعربية البسيطة' : 'بلهجتي'}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Choice label="بلهجتي" selected={explainIn === 'dialect'} onClick={() => setExplainIn('dialect')} />
                <Choice label="بالعربية البسيطة" selected={explainIn === 'fusha'} onClick={() => setExplainIn('fusha')} />
              </div>
            </SettingDisclosure>

            <SettingDisclosure title="مستواك في الإنجليزية" value={chosenLevel?.label}>
              <div className="space-y-2">
                {LEVELS.map((l) => (
                  <Choice key={l.id} label={l.label} detail={l.cefr} selected={level === l.id} onClick={() => setLevel(l.id)} />
                ))}
              </div>
              <Link to="/placement" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-foreground underline underline-offset-4">
                لا تعرف مستواك؟ خذ اختباراً قصيراً
              </Link>
            </SettingDisclosure>

            <SettingDisclosure title="الهدف الأسبوعي" value={chosenGoal && <>{chosenGoal.label} · {chosenGoal.desc}</>}>
              <div className="space-y-2">
                {GOALS.map((g) => (
                  <Choice key={g.id} label={g.label} detail={g.desc} selected={goal === g.id} onClick={() => setGoal(g.id)} />
                ))}
              </div>
            </SettingDisclosure>

            <SettingDisclosure
              title="لماذا تتعلم الإنجليزية؟"
              value={chosenReason?.labelAr ?? 'لم تختر بعد'}
              help="يحدد المواقف في قصصك وتمارين الاستماع والتدريبات."
            >
              <div className="grid gap-2 sm:grid-cols-2">
                {LEARNING_REASONS.map((r) => (
                  <Choice
                    key={r.id}
                    label={r.labelAr}
                    selected={reason === r.id}
                    onClick={() => setReason((prev) => (prev === r.id ? null : r.id))}
                  />
                ))}
              </div>
            </SettingDisclosure>

            <SettingDisclosure
              title="مواضيع تهمك"
              value={
                interests.length === 0
                  ? 'لم تختر بعد'
                  : arCount(interests.length, { one: 'موضوع واحد', two: 'موضوعان', few: 'مواضيع', many: 'موضوعاً' })
              }
              help="نكتب لك قصصاً وتمارين عن هذه المواضيع."
            >
              <div className="flex flex-wrap gap-2">
                {topicCategories.map((c) => (
                  <Choice key={c.id} pill label={c.labelAr} selected={interests.includes(c.id)} onClick={() => toggleInterest(c.id)} />
                ))}
              </div>
            </SettingDisclosure>

            <Link
              to="/liked-videos"
              className="flex min-h-[60px] items-center justify-between gap-3 border-b border-border py-2.5 text-[15px] font-semibold text-foreground no-underline hover:border-foreground/40"
            >
              فيديوهات أعجبتني
              <ChevronOpen className="h-4 w-4 text-muted-foreground" aria-hidden />
            </Link>
          </SettingsGroup>

          <SettingsGroup group={GROUPS.review}>
            <SettingRow title="طريقة المراجعة" help="بطاقات تقيّم بها نفسك، أو أسئلة متدرجة تقيّم إجابتك تلقائياً.">
              <Segmented label="طريقة المراجعة" options={REVIEW_STYLES} value={reviewStyle} onChange={setReviewStyle} />
            </SettingRow>

            <SettingRow
              title="كثافة المراجعة"
              help="الأخف مراجعات أقل ونسيان أكثر قليلاً، والمكثف مراجعات أكثر ونسيان أقل."
            >
              <Segmented<number>
                label="كثافة المراجعة"
                options={RETENTIONS}
                value={RETENTIONS.find((r) => Math.abs(r.value - desiredRetention) < 0.001)?.value ?? desiredRetention}
                onChange={setDesiredRetention}
              />
              {!fsrsWeights && fsrsCalibration !== 1 && (
                <p className="text-[13px] leading-5 text-muted-foreground">
                  الجدولة مُعايَرة تلقائياً بناءً على أدائك الفعلي (×{fsrsCalibration.toFixed(2)}).
                </p>
              )}
            </SettingRow>

            <SettingRow
              title="مواعيد على قياس ذاكرتك"
              help="نحسب مواعيد المراجعة من سجل مراجعاتك أنت بدلاً من المتوسط العام."
            >
              <p className="text-[13px] leading-5">
                {fsrsWeights && fsrsFittedAt
                  ? `الجدولة المخصصة مفعّلة (${fsrsWeightReviews ?? fsrsFit.reviewCount ?? MIN_REVIEWS_TO_FIT} مراجعة).`
                  : fsrsFit.isCounting
                    ? 'جارٍ حساب عدد المراجعات المسجّلة...'
                    : `المراجعات المسجّلة: ${fsrsFit.reviewCount ?? 0} / ${MIN_REVIEWS_TO_FIT}`}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 gap-1.5"
                onClick={() => void fsrsFit.fit()}
                disabled={!fsrsFit.eligible || fsrsFit.isFitting}
              >
                {fsrsFit.isFitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    جارٍ الملاءمة...
                  </>
                ) : fsrsWeights ? (
                  'إعادة الملاءمة على مراجعاتي'
                ) : (
                  'ملاءمة على مراجعاتي'
                )}
              </Button>
              {fsrsFit.result && (
                <p className="text-[13px] leading-5 text-muted-foreground" role="status">
                  {fsrsFit.result.status === 'fitted'
                    ? `تم تحديث الجدولة المخصصة استناداً إلى ${fsrsFit.result.reviews} مراجعة.`
                    : fsrsFit.result.status === 'kept-defaults'
                      ? 'القيم الافتراضية لا تزال أدق من الملاءمة الحالية — تم الإبقاء عليها.'
                      : `نحتاج إلى ${MIN_REVIEWS_TO_FIT} مراجعة مسجّلة على الأقل قبل الملاءمة.`}
                </p>
              )}
              {fsrsFit.error && (
                <p className="text-[13px] leading-5 text-destructive" role="alert">
                  {fsrsFit.error}
                </p>
              )}
            </SettingRow>

            <SettingSwitch
              title="ساعدني في البطاقات الصعبة"
              help="بعد عدة أخطاء في الكلمة نفسها، تظهر لك وسيلة تذكّر وأنشودة قصيرة."
              checked={leechEnabled}
              onChange={setLeechEnabled}
            />
            <SettingSwitch
              title="أظهر كلمات من نفس العائلة"
              help={<>بعد أن تجيب، ترى كلماتك الأخرى من العائلة نفسها، مثل <bdi className="font-english">act, action, active</bdi>.</>}
              checked={rootFamiliesEnabled}
              onChange={setRootFamiliesEnabled}
            />
            <SettingRow title="علامات التعثر" help="أزل العلامة عن كل بطاقة تكرر خطؤك فيها، وابدأ عدّ الأخطاء من جديد.">
              <Button variant="outline" className="min-h-11" onClick={clearAllLeeches} disabled={clearingLeeches}>
                {clearingLeeches ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الحذف" /> : 'أزل كل علامات التعثر'}
              </Button>
            </SettingRow>
          </SettingsGroup>

          <SettingsGroup group={GROUPS.look}>
            <SettingRow title="لغة الواجهة" help="لغة القوائم والأزرار. ما تتعلمه لا يتغيّر.">
              <InterfaceLanguagePicker />
              {interfaceLanguage === 'hybrid' && (
                <p className="text-[13px] leading-5 text-muted-foreground">
                  اضغط زر «ع» في أسفل الشاشة، ثم اضغط على أي نص لترى معناه بالعربية.
                </p>
              )}
            </SettingRow>
            <SettingRow title="الوضع الليلي" help="«النظام» يتبع إعداد جهازك تلقائياً.">
              <Segmented label="الوضع الليلي" options={THEMES} value={themePref} onChange={chooseTheme} />
            </SettingRow>
            <DisplayPrefsEditor />
            <HomeLayoutEditor />
            <SettingSwitch
              title="أظهر تلميحات الميزات"
              help="علامات (i) صغيرة تشرح كل ميزة. أطفئها متى ألفت المكان."
              checked={hintsEnabled}
              onChange={setHintsEnabled}
            />
          </SettingsGroup>

          {push.isSupported && (
            <SettingsGroup group={GROUPS.reminders}>
              <SettingSwitch
                title="تذكيرات المراجعة"
                help={
                  push.permission === 'denied'
                    ? 'محظورة في إعدادات المتصفح — اسمح بالإشعارات لهذا الموقع لتفعيلها.'
                    : 'تنبيه مسائي واحد عندما تكون لديك بطاقات بانتظارك.'
                }
                checked={push.isSubscribed}
                disabled={push.isBusy || push.permission === 'denied'}
                onChange={(next) => {
                  if (next) void push.subscribe();
                  else void push.unsubscribe();
                }}
              />
            </SettingsGroup>
          )}

          <SettingsGroup group={GROUPS.account}>
            <section className="space-y-4 border-b border-border py-4">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar className="h-16 w-16">
                    <AvatarImage src={avatarUrl || undefined} alt="صورة الملف الشخصي" />
                    <AvatarFallback className="text-lg font-semibold">
                      {(displayName || user?.email || '?').charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  {uploadingAvatar && (
                    <div className="absolute inset-0 grid place-items-center rounded-full bg-background/70">
                      <Loader2 className="h-6 w-6 animate-spin" aria-label="جارٍ الرفع" />
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-1">
                  <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 gap-2"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                  >
                    <Camera className="h-4 w-4" aria-hidden />
                    {avatarUrl ? 'غيّر الصورة' : 'ارفع صورة'}
                  </Button>
                  <p className="text-[13px] leading-5 text-muted-foreground">حتى 5 ميغابايت</p>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="displayName" className="text-[15px] font-semibold leading-6">الاسم الظاهر</Label>
                <Input
                  id="displayName"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="اسمك الظاهر"
                  maxLength={50}
                  dir="auto"
                  className="h-12"
                />
                <p className="text-[13px] leading-5 text-muted-foreground">
                  <span>بريدك:</span> <bdi data-no-translate>{user?.email}</bdi>
                </p>
              </div>
            </section>

            <SettingRow
              title="الاشتراك"
              help={
                subscribed
                  ? 'أدر الفواتير أو حدّث طريقة الدفع أو ألغِ متى شئت.'
                  : 'رقِّ اشتراكك لإزالة الحدود اليومية وفتح كل شيء.'
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium leading-6">
                  {subscribed ? `الباقة الفعّالة: ${tier === 'allin' ? 'الشاملة' : 'القياسية'}` : 'الباقة المجانية'}
                </p>
                {subscribed ? (
                  <Button variant="outline" className="min-h-11" onClick={handleManageSubscription} disabled={openingPortal}>
                    {openingPortal ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الفتح" /> : 'إدارة الاشتراك'}
                  </Button>
                ) : (
                  <Button variant="outline" className="min-h-11" onClick={() => navigate('/pricing')}>
                    عرض الباقات
                  </Button>
                )}
              </div>
            </SettingRow>

            <SettingSwitch
              title="أظهرني في لوحة الصدارة"
              help="يمكن للآخرين رؤية اسمك ونقاطك."
              checked={showOnLeaderboard}
              onChange={setShowOnLeaderboard}
            />
            <TutorMemoryCard />
            <SettingSwitch
              title="ساهم بتسجيلات تدريبي"
              help={
                <>
                  نحتفظ بمقاطع نطقك لتحسين التعرّف على الكلام. تبقى خاصة ولا تُنشر أبداً. التفاصيل في{' '}
                  <Link to="/terms" className="text-foreground underline underline-offset-4">الشروط</Link>.
                </>
              }
              checked={contributeAudio}
              onChange={setContributeAudio}
            />
            <Link
              to="/privacy"
              className="flex min-h-[60px] items-center justify-between gap-3 border-b border-border py-2.5 text-[15px] font-semibold text-foreground no-underline hover:border-foreground/40"
            >
              سياسة الخصوصية
              <ChevronOpen className="h-4 w-4 text-muted-foreground" aria-hidden />
            </Link>
            {user && <DeleteAccountCard email={user.email} userId={user.id} subscribed={subscribed} />}
            <Button variant="outline" onClick={handleSignOut} className="mt-5 min-h-11 w-full sm:w-auto sm:px-8">
              تسجيل الخروج
            </Button>
          </SettingsGroup>

          {/* Room for the save bar, which would otherwise cover the end of the page. */}
          {isDirty && <div aria-hidden className="h-20" />}
        </div>
      </div>

      {isDirty && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[calc(env(safe-area-inset-bottom)+6.25rem)] lg:pb-[env(safe-area-inset-bottom)] lg:ps-24">
          <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3 sm:px-6 lg:max-w-5xl">
            <p role="status" className="flex-1 text-sm leading-6">لديك تغييرات لم تُحفظ</p>
            <Button onClick={save} disabled={saving} className="h-11 shrink-0 px-6">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الحفظ" /> : 'حفظ التغييرات'}
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={leaveGuard.pendingHref !== null} onOpenChange={(open) => !open && leaveGuard.stay()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>أتخرج دون حفظ؟</AlertDialogTitle>
            <AlertDialogDescription>تغييراتك في هذه الصفحة لم تُحفظ بعد.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ابقَ هنا</AlertDialogCancel>
            <AlertDialogAction onClick={leaveGuard.leave}>اخرج دون حفظ</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
};

export default Settings;
