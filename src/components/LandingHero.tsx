import { useEffect } from "react";
import { Check, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { IngleezyLogo } from "@/components/brand/IngleezyLogo";
import { WordRow } from "@/components/caption";
import { TryALine } from "@/components/landing/TryALine";
import { IconNext } from "@/components/shared/DirectionalIcon";
import { Button } from "@/components/ui/button";
import { FIRST_LESSONS } from "@/lib/firstLesson";
import { JOIN_PATH, rememberReferral } from "@/lib/joinLink";

/**
 * The front door for someone signed out.
 *
 * It says who the app is for, shows it with one mistake Arabic leads to, and
 * then lets them do it: three real phrases explained in the dialect they pick,
 * and the whole first lesson, both without an account. Below that, what else is
 * open and what an account adds.
 *
 * Nothing here looks "Arab" on purpose: what appeals is the product.
 */
export function LandingHero() {
  const navigate = useNavigate();

  // A friend's link lands here, long before there is an account to credit.
  useEffect(() => rememberReferral(window.location.search), []);

  return (
    <div className="mx-auto max-w-5xl pb-6">
      <header className="flex items-center justify-between gap-3 pb-8 pt-2 lg:pb-14">
        <IngleezyLogo className="text-[28px]" />
        <Button asChild variant="ghost" className="min-h-11">
          <Link to="/auth">عندي حساب</Link>
        </Button>
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-14">
        <section>
          {/* The break is deliberate: left to wrap, the last word sits alone at 375px. */}
          <h1 className="text-balance font-heading text-[34px] font-semibold leading-[52px] sm:text-[46px] sm:leading-[70px]">
            الإنجليزية
            <br />
            لمن يفكّر بالعربية.
          </h1>
          <p className="mt-3 max-w-md text-[17px] leading-8 text-muted-foreground">
            دروس ومقاطع حقيقية تريك أين تختلف الإنجليزية عن العربية، ومعنى كل كلمة بلهجتك: خليجي أو مصري أو يمني.
          </p>
          <button
            type="button"
            onClick={() => navigate(JOIN_PATH)}
            className="mt-6 flex h-[60px] w-full max-w-md items-center justify-between rounded-full bg-accent pe-2 ps-6 text-lg font-semibold text-accent-foreground transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98]"
          >
            انضم للتجربة مجاناً
            <span className="grid h-11 w-11 place-items-center rounded-full bg-background text-foreground">
              <IconNext className="h-5 w-5" aria-hidden />
            </span>
          </button>
          <Button asChild variant="outline" className="mt-3 min-h-12 w-full max-w-md text-base">
            <Link to={`/learn/${FIRST_LESSONS.A1}`}>جرّب الدرس الأول كاملاً دون حساب</Link>
          </Button>
          <Mistake />
        </section>

        <TryALine />
      </div>

      <div className="mt-12 grid gap-x-14 gap-y-10 lg:mt-20 lg:grid-cols-2">
        <section aria-labelledby="landing-open">
          <h2 id="landing-open" className="border-b border-foreground pb-2 font-sans text-lg font-semibold leading-8">مفتوح لك الآن</h2>
          <WordRow to="/discover" title="شاهد المقاطع" subtitle="مقاطع قصيرة مع النص والترجمة" word="Watch" />
          <WordRow to="/placement" title="اعرف مستواك" subtitle="20 سؤالاً في 5 دقائق تقريباً" word="Level" />
          <WordRow to="/words-you-know" title="كلمات إنجليزية تعرفها" subtitle="تستعملها بالعربية كل يوم" word="You know" />
          <WordRow to="/everyday-phrases" title="كيف تقول «نعيماً»؟" subtitle="عبارات نقولها كل يوم، وما يقابلها" word="Every day" />
          <WordRow to="/sounds" title="أصوات الإنجليزية" subtitle="الأصوات غير الموجودة في العربية" word="Sounds" />
        </section>

        <section aria-labelledby="landing-account">
          <h2 id="landing-account" className="border-b border-foreground pb-2 font-sans text-lg font-semibold leading-8">ومع حسابك</h2>
          <dl>
            <Reason title="تحفظ الكلمة من المقطع" body="المس أي كلمة وأنت تشاهد، فتُحفظ مع الجملة التي سمعتها فيها." />
            <Reason title="تراجعها قبل أن تنساها" body="يختار التطبيق موعد كل كلمة بحسب ما تتذكّره أنت." />
            <Reason title="تتكلّم وتُصحَّح" body="تحدّث مع المعلّم بصوتك، ويشرح لك أخطاءك بلهجتك." />
          </dl>
        </section>
      </div>
    </div>
  );
}

/** One mistake from the first lesson, with the reason an Arabic speaker makes it. */
function Mistake() {
  return (
    <section aria-labelledby="landing-mistake" className="mt-8 max-w-md rounded-2xl bg-card p-4">
      <h2 id="landing-mistake" className="font-sans text-[15px] font-semibold leading-6">خطأ سببه العربية</h2>
      <p data-no-translate dir="ltr" lang="en" className="mt-2 flex items-start gap-2 font-english text-[17px] leading-7 text-muted-foreground">
        <X className="mt-1 h-5 w-5 shrink-0 text-destructive" aria-hidden />
        <s>I engineer.</s>
      </p>
      <p data-no-translate dir="ltr" lang="en" className="flex items-start gap-2 font-english text-[17px] font-semibold leading-7">
        <Check className="mt-1 h-5 w-5 shrink-0 text-success" aria-hidden />
        <span>I'm an engineer.</span>
      </p>
      <p className="mt-2 text-[15px] leading-7">
        نقول بالعربية «أنا مهندس» دون فعل، فننقلها كما هي. الإنجليزية تحتاج am وan. في كل درس خطأ مثل هذا، مع سببه.
      </p>
    </section>
  );
}

function Reason({ title, body }: { title: string; body: string }) {
  return (
    <div className="border-b border-border py-3">
      <dt className="text-[15px] font-semibold leading-6">{title}</dt>
      <dd className="text-[13px] leading-6 text-muted-foreground">{body}</dd>
    </div>
  );
}
