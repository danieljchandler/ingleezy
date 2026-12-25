import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { IngleezyLogo } from '@/components/brand/IngleezyLogo';
import { WordArt } from '@/components/caption';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingPanel } from '@/components/loading/LoadingPanel';
import { markTourPending } from '@/components/onboarding/OnboardingTour';
import { ChevronOpen } from '@/components/shared/DirectionalIcon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DIALECT_OPTIONS, type Dialect } from '@/config';
import { useDialect } from '@/contexts/DialectContext';
import { LEARNING_REASONS, reasonLabel } from '@/data/learningReasons';
import { getTopicCategories } from '@/data/listenTopics';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { clearOnboardingDraft, readOnboardingDraft, saveOnboardingDraft } from '@/lib/onboardingDraft';
import { forgetReferral, readReferral } from '@/lib/joinLink';
import { clearPendingInvite, readPendingInvite } from '@/lib/pendingInvite';
import { cn } from '@/lib/utils';

type Step = 'welcome' | 'dialect' | 'level' | 'purpose' | 'goal';

const STEPS: Step[] = ['welcome', 'dialect', 'level', 'purpose', 'goal'];

const LEVELS = [
  { id: 'beginner', label: 'مبتدئ تماماً', desc: 'لا أعرف أي إنجليزية', cefr: 'Pre-A1' },
  { id: 'basic', label: 'أساسي', desc: 'أعرف بعض الكلمات والتحيات', cefr: 'A1' },
  { id: 'elementary', label: 'ابتدائي', desc: 'أستطيع تكوين جمل بسيطة', cefr: 'A2' },
  { id: 'intermediate', label: 'متوسط', desc: 'أستطيع إجراء محادثات بسيطة', cefr: 'B1' },
  { id: 'advanced', label: 'متقدم', desc: 'أفهم معظم الإنجليزية المحكية', cefr: 'B2+' },
];

const GOALS = [
  { id: 'casual', label: 'خفيف', desc: '5 دقائق يومياً · 2-3 أيام أسبوعياً', reviewTarget: 20, xpTarget: 100 },
  { id: 'regular', label: 'منتظم', desc: '10 دقائق يومياً · 4-5 أيام أسبوعياً', reviewTarget: 50, xpTarget: 300 },
  { id: 'serious', label: 'جاد', desc: '20 دقيقة يومياً · كل يوم', reviewTarget: 100, xpTarget: 500 },
  { id: 'intensive', label: 'مكثّف', desc: '+30 دقيقة يومياً · كل يوم', reviewTarget: 150, xpTarget: 750 },
];

/** One answer: its name, what it means, and a tick when it is the one. */
function Option({ selected, title, desc, tag, onClick }: { selected: boolean; title: string; desc?: string; tag?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex min-h-[60px] w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-start transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        selected ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted',
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="font-semibold leading-6">{title}</span>
          {tag && <span dir="ltr" className={cn('text-xs', !selected && 'text-muted-foreground')}>{tag}</span>}
        </span>
        {desc && <span className={cn('block text-[13px] leading-5', !selected && 'text-muted-foreground')}>{desc}</span>}
      </span>
      {selected && <Check className="h-5 w-5 shrink-0" aria-hidden />}
    </button>
  );
}

function StepPage({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div>
      <h1 className="font-heading text-[28px] font-semibold leading-[42px]">{title}</h1>
      <p className="mb-5 mt-1 text-[15px] leading-7 text-muted-foreground">{lead}</p>
      {children}
    </div>
  );
}

const Onboarding = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, loading } = useAuth();
  const { activeDialect, setDialect: applyDialect } = useDialect();
  // Answers survive a trip to the placement test and back (onboardingDraft.ts).
  const [draft] = useState(readOnboardingDraft);
  const [step, setStep] = useState<Step>(() => STEPS.find((s) => s === draft?.step) ?? 'welcome');
  const [name, setName] = useState(draft?.name ?? '');
  const [dialect, setDialect] = useState<Dialect>(draft?.dialect ?? activeDialect);
  const [level, setLevel] = useState(draft?.level ?? 'beginner');
  const [goal, setGoal] = useState(draft?.goal ?? 'regular');
  const [reason, setReason] = useState<string | null>(draft?.reason ?? null);
  const [interests, setInterests] = useState<string[]>(draft?.interests ?? []);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    saveOnboardingDraft({ step, dialect, level, goal, reason, interests, name });
  }, [step, dialect, level, goal, reason, interests, name]);

  // A new question starts at its top, not where the last list was scrolled to.
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [step]);

  // Same taxonomy the Listen catalog uses, scoped to the dialect just picked —
  // no second topic vocabulary to keep in sync.
  const topicCategories = getTopicCategories(dialect);

  const toggleInterest = (id: string) =>
    setInterests((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate('/auth');
    }
  }, [loading, isAuthenticated, navigate]);

  // A code given at sign-up, before the address was confirmed (pendingInvite.ts).
  // Best effort: the account exists either way.
  const email = user?.email;
  useEffect(() => {
    const code = readPendingInvite(email);
    if (!code) return;
    clearPendingInvite();
    void supabase.rpc('redeem_invite_code', { _code: code }).then(({ error }) => {
      if (error) console.warn('[onboarding] invite code not redeemed', error.message);
    });
  }, [email]);

  // The friend who sent them here, credited once. An answer of any kind (used,
  // unknown, their own) is final; only a call that never arrived is kept.
  const userId = user?.id;
  useEffect(() => {
    const code = userId ? readReferral() : null;
    if (!code) return;
    void supabase.functions.invoke('referral', { body: { action: 'redeem', code } }).then(({ error }) => {
      if (error) console.warn('[onboarding] referral code not redeemed', error.message);
      if (!error || error.name === 'FunctionsHttpError') forgetReferral();
    });
  }, [userId]);

  const currentStepIndex = STEPS.indexOf(step);

  const next = () => {
    const nextIndex = currentStepIndex + 1;
    if (nextIndex < STEPS.length) {
      setStep(STEPS[nextIndex]);
    }
  };

  const prev = () => {
    const prevIndex = currentStepIndex - 1;
    if (prevIndex >= 0) {
      setStep(STEPS[prevIndex]);
    }
  };

  const finish = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const selectedGoal = GOALS.find((g) => g.id === goal);

      const { error } = await supabase
        .from('profiles' as any)
        .update({
          onboarding_completed: true,
          // Left blank, the name the account started with stays.
          ...(name.trim() ? { display_name: name.trim() } : {}),
          preferred_dialect: dialect,
          proficiency_level: level,
          weekly_goal: goal,
          // Both feed the server-side learner profile that content generators
          // are conditioned on. Nullable/empty is fine — the profile simply
          // omits whatever it doesn't know.
          learning_reason: reasonLabel(reason),
          interests,
        } as any)
        .eq('user_id', user.id);

      if (error) throw error;

      // Set weekly goal based on selection.
      //
      // Through the RPC, not a direct upsert: 20260529150401 dropped the
      // client's INSERT and UPDATE policies on weekly_goals, so the upsert this
      // replaces had been failing against RLS — unchecked, so the goal a
      // learner chose in onboarding was silently discarded. The week start is
      // the server's too; this built a SUNDAY one while the card that reads it
      // builds a Monday, so even a permitted write landed on the wrong row.
      if (selectedGoal) {
        const { error: goalError } = await supabase.rpc('set_weekly_goal', {
          _target_reviews: selectedGoal.reviewTarget,
          _target_xp: selectedGoal.xpTarget,
        });
        if (goalError) throw goalError;
      }

      // The rest of the app reads the dialect from its context, not the profile.
      if (dialect !== activeDialect) applyDialect(dialect);
      clearOnboardingDraft();
      markTourPending();
      toast.success('أهلاً بك في إنجليزي!');
      navigate('/');
    } catch (e) {
      console.error(e);
      toast.error('تعذّر حفظ التفضيلات');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <LoadingPanel variant="page" />
      </AppShell>
    );
  }

  const last = currentStepIndex === STEPS.length - 1;

  return (
    <AppShell>
      <div className="mx-auto max-w-lg py-4">
        <div className="mb-7 flex items-center gap-3">
          <div aria-hidden className="flex flex-1 gap-1.5">
            {STEPS.map((id, i) => (
              <span key={id} className={cn('h-1.5 flex-1 rounded-full', i <= currentStepIndex ? 'bg-foreground' : 'bg-muted')} />
            ))}
          </div>
          <p className="shrink-0 text-[13px] leading-5 text-muted-foreground">{`الخطوة ${currentStepIndex + 1} من ${STEPS.length}`}</p>
        </div>

        {step === 'welcome' && (
          <div>
            <div className="mb-8"><IngleezyLogo className="text-[30px]" /></div>
            <div className="[container-type:inline-size]"><WordArt word="Hello." arabic="أهلاً" max={7} className="text-end" /></div>
            <h1 className="mt-2 font-heading text-[28px] font-semibold leading-[42px]">مرحباً بك في إنجليزي</h1>
            <p className="mt-1 text-[15px] leading-7 text-muted-foreground">
              تتعلّم الإنجليزية من مقاطع ومحادثات حقيقية، والشرح بلهجتك. أربعة أسئلة قصيرة ونبدأ.
            </p>
            <label htmlFor="onboarding-name" className="mt-6 block text-sm font-semibold leading-6">بماذا نناديك؟ (اختياري)</label>
            <Input
              id="onboarding-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              autoComplete="given-name"
              dir="auto"
              className="mt-1.5 h-12 text-base"
            />
            <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">يظهر هذا الاسم للمتعلّمين الآخرين في لوحة الصدارة.</p>
            <Button onClick={next} className="mt-6 h-[54px] w-full bg-accent text-base text-accent-foreground hover:bg-accent/90">
              لنبدأ
            </Button>
          </div>
        )}

        {step === 'dialect' && (
          <StepPage title="ما لهجتك؟" lead="نشرح لك الإنجليزية بلهجتك. تغيّرها لاحقاً من الإعدادات.">
            <div className="space-y-2">
              {DIALECT_OPTIONS.map((d) => (
                <Option
                  key={d.id}
                  selected={dialect === d.id}
                  title={d.labelAr}
                  desc={d.desc}
                  onClick={() => {
                    setDialect(d.id);
                    // At once: the placement test, one step on, explains in it.
                    applyDialect(d.id);
                  }}
                />
              ))}
            </div>
          </StepPage>
        )}

        {step === 'level' && (
          <StepPage title="ما مستواك في الإنجليزية؟" lead="نختار لك محتوى يناسبك، ويتغيّر مع تقدّمك.">
            <button
              type="button"
              onClick={() => navigate('/placement?from=onboarding')}
              className="mb-5 flex min-h-[60px] w-full items-center gap-3 border-y border-border py-2.5 text-start hover:border-foreground/40"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-6">غير متأكد؟ خذ اختبار تحديد المستوى</span>
                <span className="block text-[13px] leading-5 text-muted-foreground">20 سؤالاً، نحو 5 دقائق، ثم تعود إلى هنا</span>
              </span>
              <ChevronOpen className="h-5 w-5 shrink-0" aria-hidden />
            </button>
            <div className="space-y-2">
              {LEVELS.map((l) => (
                <Option key={l.id} selected={level === l.id} title={l.label} tag={l.cefr} desc={l.desc} onClick={() => setLevel(l.id)} />
              ))}
            </div>
          </StepPage>
        )}

        {step === 'purpose' && (
          <StepPage title="لماذا تريد تعلم الإنجليزية؟" lead="يحدد هذا المواقف والمواضيع التي نكتب عنها. السؤالان اختياريان.">
            <div className="space-y-2">
              {LEARNING_REASONS.map((r) => (
                <Option
                  key={r.id}
                  selected={reason === r.id}
                  title={r.labelAr}
                  desc={r.descAr}
                  onClick={() => setReason((prev) => (prev === r.id ? null : r.id))}
                />
              ))}
            </div>
            <h2 className="mt-7 font-sans text-base font-semibold leading-7">مواضيع تستمتع بها</h2>
            <p className="mb-3 text-[13px] leading-5 text-muted-foreground">نعتمد عليها في القصص والاستماع.</p>
            <div className="flex flex-wrap gap-2">
              {topicCategories.map((c) => {
                const selected = interests.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleInterest(c.id)}
                    aria-pressed={selected}
                    className={cn(
                      'min-h-11 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground hover:bg-muted',
                    )}
                  >
                    {c.labelAr}
                  </button>
                );
              })}
            </div>
          </StepPage>
        )}

        {step === 'goal' && (
          <StepPage title="حدد هدفك الأسبوعي" lead="كم من الوقت يمكنك تخصيصه للتعلم؟">
            <div className="space-y-2">
              {GOALS.map((g) => (
                <Option key={g.id} selected={goal === g.id} title={g.label} desc={g.desc} onClick={() => setGoal(g.id)} />
              ))}
            </div>
          </StepPage>
        )}

        {step !== 'welcome' && (
          <div className="mt-6 flex gap-3">
            <Button variant="outline" onClick={prev} className="h-12 px-6">رجوع</Button>
            <Button onClick={last ? () => void finish() : next} disabled={saving} className="h-12 flex-1 text-base">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الحفظ" /> : last ? 'ابدأ التعلم' : 'متابعة'}
            </Button>
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default Onboarding;
