import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  useSubscription,
  ANNUAL_BILLING_AVAILABLE,
  SUBSCRIPTION_TIERS,
  type BillingCadence,
} from '@/hooks/useSubscription';
import { AppShell } from '@/components/layout/AppShell';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageCorner } from '@/components/shell/PageCorner';
import { LoadingPanel } from '@/components/loading/LoadingPanel';
import { Button } from '@/components/ui/button';
import { Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { PAGE_HINTS } from '@/lib/pageHints';
import { cn } from '@/lib/utils';

const FREE_FEATURES = ['تصفح مواضيع المفردات', 'مراجعة أساسية بالبطاقات', '10 كلمات محفوظة', 'فيديوهات محدودة في اكتشف'];

const FAQ = [
  {
    q: 'هل الشرح متاح بلهجتي؟',
    a: 'نعم. كل الباقات تشرح الإنجليزية بلهجتك — خليجي أو مصري أو يمني — مع الفصحى كطبقة إضافية. اللهجة تحدد لغة الشرح، لا ما تدرسه: المحتوى الإنجليزي واحد للجميع.',
  },
  {
    q: 'ما الذي يُحتسب ضمن حد المفردات؟',
    a: 'الكلمات التي تحفظها في «كلماتي» فقط. تصفح المواضيع والتفريغات وفيديوهات اكتشف بلا حدود. المجانية تشمل 10 كلمات محفوظة، والقياسية 100، والشاملة بلا حد.',
  },
  {
    q: 'هل أستطيع تغيير الباقة أو الإلغاء لاحقاً؟',
    a: 'نعم. رقِّ أو خفِّض أو ألغِ متى شئت من زر إدارة الاشتراك. يبقى الإلغاء سارياً حتى نهاية فترة الفوترة — بلا رسوم مفاجئة.',
  },
  {
    q: 'هل أحتفظ بتقدّمي إن خفّضت الباقة؟',
    a: 'دائماً. سلسلتك ونقاطك وكلماتك المحفوظة وسجل مراجعاتك مرتبطة بحسابك لا بباقتك. وإن تجاوزت حدود الباقة الأدنى، تصبح العناصر الأقدم للقراءة فقط حتى ترقّي مجدداً.',
  },
  {
    q: 'هل توجد تجربة مجانية؟',
    a: 'الباقة المجانية دائمة — استخدمها ما شئت. أما الباقات المدفوعة فتأتي بضمان استرداد خلال 7 أيام بدل تجربة محدودة بوقت، لتجرّب كل ميزة بالكامل.',
  },
  {
    q: 'هل لديكم أسعار للطلاب أو اشتراك سنوي؟',
    a: 'الاشتراك السنوي (شهران مجاناً) وخصومات الطلاب قادمة بعد الإطلاق بقليل. راسلنا على hello@ingleezy.app لنخبرك.',
  },
];

interface PlanProps {
  name: string;
  /** Standard and All-In are written in English letters. */
  english?: boolean;
  blurb: string;
  price: number;
  /** Paid once a year: the price above is for the year. */
  annual?: boolean;
  features: readonly string[];
  badge?: string;
  current?: boolean;
  action?: ReactNode;
  className?: string;
}

function Plan({ name, english, blurb, price, annual, features, badge, current, action, className }: PlanProps) {
  return (
    <section className={cn('flex flex-col rounded-3xl bg-card p-5', className)}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 className={cn('text-xl font-bold leading-7', english ? 'font-english' : 'font-sans')}>{name}</h2>
        {current ? (
          <span className="rounded-full bg-primary px-3 py-0.5 text-[13px] font-medium leading-6 text-primary-foreground">باقتك</span>
        ) : (
          badge && <span className="rounded-full border border-foreground/60 px-3 py-0.5 text-[13px] font-medium leading-6">{badge}</span>
        )}
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{blurb}</p>
      <p className="mt-4 flex items-baseline gap-1.5">
        <span dir="ltr" className="font-display text-[44px] font-bold leading-[48px]">${price}</span>
        <span className="text-sm text-muted-foreground">{annual ? 'في السنة' : 'في الشهر'}</span>
      </p>
      {annual && (
        <p className="text-[13px] leading-5 text-muted-foreground">{`$${(price / 12).toFixed(2)} في الشهر، تُدفع سنوياً`}</p>
      )}
      <ul className="mb-6 mt-5 flex-1 space-y-2.5">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5 text-[15px] leading-6">
            <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      {action}
    </section>
  );
}

const Pricing = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const { subscribed, tier, loading: subLoading, createCheckout, openCustomerPortal } = useSubscription();
  // Annual is the default when available: it is the plan most learners should
  // take (two months free) and the one the business should lead with.
  const [cadence, setCadence] = useState<BillingCadence>(
    ANNUAL_BILLING_AVAILABLE ? 'annual' : 'monthly',
  );

  const handleSubscribe = async (selectedTier: 'standard' | 'allin') => {
    if (!user) {
      navigate('/auth');
      return;
    }

    try {
      await createCheckout(selectedTier, cadence);
    } catch (err) {
      toast({
        title: 'خطأ',
        description: 'تعذّر بدء عملية الدفع. حاول من جديد.',
        variant: 'destructive',
      });
    }
  };

  const handleManageSubscription = async () => {
    try {
      await openCustomerPortal();
    } catch (err) {
      toast({
        title: 'خطأ',
        description: 'تعذّر فتح إدارة الاشتراك. حاول من جديد.',
        variant: 'destructive',
      });
    }
  };

  const loading = authLoading || subLoading;
  const annual = cadence === 'annual';
  const priceOf = (plan: 'standard' | 'allin') =>
    annual ? SUBSCRIPTION_TIERS[plan].annualPrice : SUBSCRIPTION_TIERS[plan].price;

  const paidAction = (plan: 'standard' | 'allin') =>
    tier === plan ? (
      <Button variant="outline" className="h-12 w-full" onClick={handleManageSubscription}>
        إدارة الاشتراك
      </Button>
    ) : (
      <Button
        variant={plan === 'allin' ? 'default' : 'outline'}
        className={cn('h-12 w-full text-base', plan === 'allin' && 'bg-accent text-accent-foreground hover:bg-accent/90')}
        onClick={() => handleSubscribe(plan)}
      >
        {user ? 'اشترك' : 'أنشئ حساباً للاشتراك'}
      </Button>
    );

  return (
    <AppShell wide>
      <PageCorner className="mb-5" />
      <PageHeader
        title="اختر باقتك"
        word="Plans"
        hint={PAGE_HINTS['pricing']}
        subtitle="إنجليزي في مرحلة تجريبية مغلقة. الأسعار أدناه للإطلاق العام القادم."
      />

      {loading ? (
        <LoadingPanel variant="page" />
      ) : (
        <>
          {subscribed && tier && (
            <div className="mb-6 flex items-center justify-between gap-3 border-y border-border py-2">
              <p className="font-semibold leading-6">{`أنت على باقة ${SUBSCRIPTION_TIERS[tier].name}`}</p>
              <Button variant="outline" className="min-h-11" onClick={handleManageSubscription}>
                إدارة
              </Button>
            </div>
          )}

          {ANNUAL_BILLING_AVAILABLE && (
            <div className="mb-6 flex gap-2">
              <Button variant={annual ? 'default' : 'outline'} aria-pressed={annual} className="min-h-11" onClick={() => setCadence('annual')}>
                سنوي، شهران مجاناً
              </Button>
              <Button variant={annual ? 'outline' : 'default'} aria-pressed={!annual} className="min-h-11" onClick={() => setCadence('monthly')}>
                شهري
              </Button>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            {/* On a phone the paid plans come first: the free one is what they have. */}
            <Plan
              name="مجاني"
              blurb="ابدأ بالأساسيات"
              price={0}
              features={FREE_FEATURES}
              className="order-last lg:order-none"
              action={
                user && !subscribed ? (
                  <Button variant="outline" className="h-12 w-full" disabled>
                    باقتك الحالية
                  </Button>
                ) : undefined
              }
            />
            <Plan
              name={SUBSCRIPTION_TIERS.standard.name}
              english
              blurb="للمتعلم الجاد"
              price={priceOf('standard')}
              annual={annual}
              features={SUBSCRIPTION_TIERS.standard.features}
              current={tier === 'standard'}
              action={paidAction('standard')}
            />
            <Plan
              name={SUBSCRIPTION_TIERS.allin.name}
              english
              blurb="كل شيء بلا حدود"
              price={priceOf('allin')}
              annual={annual}
              features={SUBSCRIPTION_TIERS.allin.features}
              badge="الأفضل قيمة"
              current={tier === 'allin'}
              action={paidAction('allin')}
              className="order-first lg:order-none"
            />
          </div>

          <p className="mt-5 text-sm leading-6 text-muted-foreground">
            كل الباقات المدفوعة معها ضمان استرداد المال خلال 7 أيام، وتلغي متى شئت.
          </p>

          <section className="mt-12">
            <h2 className="mb-2 font-heading text-2xl font-semibold leading-9">الأسئلة الشائعة</h2>
            <div className="divide-y divide-border border-y border-border">
              {FAQ.map(({ q, a }) => (
                <div key={q} className="gap-8 py-4 lg:grid lg:grid-cols-[2fr_3fr]">
                  <h3 className="font-sans text-base font-semibold leading-7">{q}</h3>
                  <p className="mt-1 text-[15px] leading-7 text-muted-foreground lg:mt-0">{a}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </AppShell>
  );
};

export default Pricing;
