import { Link } from "react-router-dom";
import { WordRow } from "@/components/caption/WordRow";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { SayingList } from "@/components/sayings/SayingList";
import { PageCorner } from "@/components/shell/PageCorner";
import { countSayings, EVERYDAY_PHRASES } from "@/data/sayings";
import { useAuth } from "@/hooks/useAuth";
import { JOIN_PATH } from "@/lib/joinLink";

/** What Arabic speakers say all day, and what to say in English instead of translating it. */
const EverydayPhrases = () => {
  const { isAuthenticated } = useAuth();
  return (
    <AppShell>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="محادثة"
        title="كيف تقول «نعيماً» بالإنجليزية؟"
        word="Every day"
        subtitle={`${countSayings(EVERYDAY_PHRASES)} عبارة نقولها كل يوم، وما يقوله المتحدث بالإنجليزية في الموقف نفسه.`}
      />
      <SayingList groups={EVERYDAY_PHRASES} source="everyday-phrases" />
      <div className="mt-8 border-t border-border">
        <WordRow to="/words-you-know" title="كلمات إنجليزية تعرفها" subtitle="تستعملها بالعربية كل يوم" word="You know" />
        <WordRow to="/how-do-i-say" title="كيف أقول…؟" subtitle="اكتب عبارة أخرى واعرف كيف تُقال" word="How do I" />
      </div>
      {!isAuthenticated && (
        <p className="mt-6 text-[15px] leading-7 text-muted-foreground">
          <Link to={JOIN_PATH} className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4">أنشئ حساباً لتحفظ العبارات وتراجعها</Link>
        </p>
      )}
    </AppShell>
  );
};

export default EverydayPhrases;
