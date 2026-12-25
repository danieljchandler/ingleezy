import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DIALECT_LABELS } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { useExplainIn } from "@/hooks/useExplainIn";
import type { TopicWithWords } from "@/hooks/useTopic";
import type { LessonContent } from "@/lib/lessonContent";
import { cn } from "@/lib/utils";
import { ArabicText } from "./ArabicText";
import { SayButton } from "./SayButton";
import { StepTitle } from "./StepTitle";

/** What the lesson is for, before anything is asked of the learner. */
export function IntroStep({ lesson, content }: { lesson: TopicWithWords; content: LessonContent }) {
  return (
    <div>
      <header className="mb-5" data-no-translate>
        <p dir="ltr" lang="en" className="text-start font-display text-4xl font-bold leading-tight">{lesson.name}</p>
        <h1 dir="rtl" lang="ar" className="mt-2 font-heading text-[26px] font-semibold leading-10">{lesson.name_arabic}</h1>
      </header>
      <p data-no-translate dir="rtl" lang="ar" className="text-[17px] leading-8">{content.scene}</p>
      <section className="mt-6 rounded-[28px] bg-accent p-5 text-accent-foreground">
        <h2 className="text-[15px] font-semibold leading-6">بعد هذا الدرس</h2>
        <ul data-no-translate dir="rtl" lang="ar" className="mt-2 space-y-2">
          {content.canDo.map((goal) => (
            <li key={goal.en} className="text-[17px] font-semibold leading-8">{goal.ar}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** The learner's dialect or simple Arabic, where the lesson has both. */
function ExplainIn({ value, onChange }: { value: "dialect" | "fusha"; onChange: (value: "dialect" | "fusha") => void }) {
  const { activeDialect } = useDialect();
  const option = (id: "dialect" | "fusha", label: string) => (
    <button
      type="button"
      aria-pressed={value === id}
      onClick={() => onChange(id)}
      className={cn(
        "min-h-11 rounded-full px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        value === id ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted",
      )}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="لغة الشرح" className="mb-4 flex gap-2">
      {option("dialect", DIALECT_LABELS[activeDialect])}
      {option("fusha", "فصحى")}
    </div>
  );
}

/** The dialect's version of this lesson's explanations, or null to show the simple Arabic. */
function useDialectText(content: LessonContent) {
  const { activeDialect } = useDialect();
  const [explainIn, setExplainIn] = useExplainIn();
  const own = content.dialects?.[activeDialect] ?? null;
  return {
    own: explainIn === "dialect" ? own : null,
    picker: own ? <ExplainIn value={explainIn} onChange={setExplainIn} /> : null,
  };
}

export function GrammarStep({ content }: { content: LessonContent }) {
  const { grammar } = content;
  const { own, picker } = useDialectText(content);
  return (
    <div>
      <StepTitle title="القاعدة" word="Grammar" />
      {picker}
      <div data-no-translate>
        <h2 dir="rtl" lang="ar" className="text-xl font-semibold leading-8"><ArabicText>{grammar.titleAr}</ArabicText></h2>
        <div dir="rtl" lang="ar" className="mt-2 space-y-2">
          {(own?.grammar ?? grammar.explain).map((line) => (
            <p key={line} className="text-[16px] leading-8"><ArabicText>{line}</ArabicText></p>
          ))}
        </div>
        <ul className="mt-4 border-t border-border">
          {grammar.examples.map((example) => (
            <li key={example.en} dir="ltr" className="flex items-center gap-2 border-b border-border py-2">
              <div className="min-w-0 flex-1">
                <p lang="en" className="text-start font-english text-[17px] font-semibold leading-7">{example.en}</p>
                <p dir="rtl" lang="ar" className="text-start font-arabic text-[15px] leading-6 text-muted-foreground">{example.ar}</p>
              </div>
              <SayButton text={example.en} />
            </li>
          ))}
        </ul>
      </div>
      <section className="mt-5 rounded-2xl bg-card p-4">
        <h2 className="text-[15px] font-semibold leading-6">خطأ شائع عند المتحدثين بالعربية</h2>
        <div data-no-translate>
          <p dir="ltr" className="mt-2 flex items-start gap-2 font-english text-[17px] leading-7 text-muted-foreground">
            <X className="mt-1 h-5 w-5 shrink-0 text-destructive" aria-hidden />
            <s>{grammar.mistake.wrong}</s>
          </p>
          <p dir="ltr" className="flex items-start gap-2 font-english text-[17px] font-semibold leading-7">
            <Check className="mt-1 h-5 w-5 shrink-0 text-success" aria-hidden />
            <span>{grammar.mistake.right}</span>
          </p>
          <p dir="rtl" lang="ar" className="mt-2 text-[15px] leading-7"><ArabicText>{own?.mistake ?? grammar.mistake.why}</ArabicText></p>
        </div>
      </section>
    </div>
  );
}

export function SoundStep({ content }: { content: LessonContent }) {
  const { sound } = content;
  const { own, picker } = useDialectText(content);
  return (
    <div>
      <StepTitle title="أذنك ولسانك" word="Sound" />
      {picker}
      <div data-no-translate>
        <h2 dir="rtl" lang="ar" className="text-xl font-semibold leading-8"><ArabicText>{sound.titleAr}</ArabicText></h2>
        <p dir="rtl" lang="ar" className="mt-2 text-[16px] leading-8"><ArabicText>{own?.sound ?? sound.explain}</ArabicText></p>
        <ul className="mt-4 border-t border-border">
          {sound.examples.map((example) => (
            <li key={example.en} dir="ltr" className="flex items-center gap-2 border-b border-border py-2">
              <div className="min-w-0 flex-1">
                <p lang="en" className="text-start font-english text-[17px] font-semibold leading-7">{example.en}</p>
                {example.note && <p dir="rtl" lang="ar" className="text-start font-arabic text-[15px] leading-6 text-muted-foreground"><ArabicText>{example.note}</ArabicText></p>}
              </div>
              <SayButton text={example.en} />
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-[15px] leading-7 text-muted-foreground">اسمع كل سطر، ثم قله بصوت مسموع مرتين.</p>
    </div>
  );
}

/** Say it aloud, then see and hear one good way to say it. The learner judges; nothing is scored. */
export function SpeakStep({ speak }: { speak: LessonContent["speak"] }) {
  const [shown, setShown] = useState<ReadonlySet<number>>(new Set());
  return (
    <div>
      <StepTitle title="دورك لتتكلم" word="Speak" note="قل الجملة بصوت مسموع أولاً، ثم اكشف جواباً مقترحاً وقارن." />
      <ol className="border-t border-border">
        {speak.map((item, i) => (
          <li key={item.en} className="border-b border-border py-3">
            <p data-no-translate dir="rtl" lang="ar" className="text-[17px] font-semibold leading-8">{item.ar}</p>
            {shown.has(i) ? (
              <div data-no-translate dir="ltr" className="flex items-center gap-2">
                <p lang="en" className="min-w-0 flex-1 text-start font-english text-[17px] leading-7">{item.en}</p>
                <SayButton text={item.en} />
              </div>
            ) : (
              <Button variant="outline" size="sm" className="mt-1" onClick={() => setShown((s) => new Set(s).add(i))}>
                قلتها، أرني الجواب
              </Button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
