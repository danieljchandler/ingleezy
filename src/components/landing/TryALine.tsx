import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconNext } from "@/components/shared/DirectionalIcon";
import { DIALECTS, DIALECT_LABELS, type Dialect } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { DEMO_LINES } from "@/data/landingDemo";
import { JOIN_PATH } from "@/lib/joinLink";
import { cn } from "@/lib/utils";
import { sayWord } from "@/lib/wordVoice";

/**
 * A minute of the app, for a visitor with no account.
 *
 * One line at a time: hear it, press the phrase school never taught, and read
 * it in your own dialect. Then one question to show it stuck. It runs on three
 * lines written into the page and the browser's own voice, so it costs nothing
 * and works before the first server call. The dialect chosen here is the one
 * onboarding starts from.
 */
export function TryALine() {
  const navigate = useNavigate();
  const { activeDialect, setDialect } = useDialect();
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [silent, setSilent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const line = DEMO_LINES[step];
  const asking = step === DEMO_LINES.length;
  // The question is about the last phrase; the answers are all three meanings.
  const asked = DEMO_LINES[DEMO_LINES.length - 1];
  const right = picked !== null && DEMO_LINES[picked] === asked;

  const go = (next: number) => {
    setStep(next);
    setShown(false);
    setPicked(null);
    // The button that was pressed is gone, so the focus moves with the content.
    heading.current?.focus();
  };

  const hear = async () => {
    if (!line) return;
    try {
      await sayWord(`${line.before}${line.phrase}${line.after}`, "en-US-JennyNeural");
      setSilent(false);
    } catch {
      setSilent(true);
    }
  };

  return (
    <section aria-labelledby="try-a-line" className="rounded-[28px] bg-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="try-a-line" ref={heading} tabIndex={-1} className="font-sans text-[15px] font-semibold leading-6 focus:outline-none">
          {asking ? "هل ثبتت معك؟" : "جرّب الآن، دون حساب"}
        </h2>
        <span aria-hidden className="flex gap-1.5">
          {[...DEMO_LINES, asked].map((_, i) => (
            <span key={i} className={cn("h-1.5 w-5 rounded-full", i <= step ? "bg-foreground" : "bg-muted")} />
          ))}
        </span>
      </div>

      <div role="group" aria-label="لهجة الشرح" className="mt-4 flex gap-1 rounded-full bg-muted p-1">
        {DIALECTS.map((dialect: Dialect) => (
          <button
            key={dialect}
            type="button"
            aria-pressed={dialect === activeDialect}
            onClick={() => setDialect(dialect)}
            className={cn(
              "min-h-11 flex-1 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              dialect === activeDialect ? "bg-primary text-primary-foreground" : "text-foreground",
            )}
          >
            {DIALECT_LABELS[dialect]}
          </button>
        ))}
      </div>

      {line ? (
        <>
          <p lang="en" dir="ltr" className="mt-6 min-h-[5.5rem] font-english text-[28px] font-bold leading-[1.55] tracking-[-0.02em]">
            {line.before}
            <button
              type="button"
              aria-expanded={shown}
              onClick={() => setShown(true)}
              className={cn(
                "rounded-lg px-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                shown ? "bg-accent text-accent-foreground" : "underline decoration-accent decoration-4 underline-offset-[6px]",
              )}
            >
              {line.phrase}
            </button>
            {line.after}
          </p>

          <div aria-live="polite" className="min-h-[5rem]">
            {shown ? (
              <div data-no-translate>
                <p className="text-xl font-semibold leading-9">{line.meaning[activeDialect].phrase}</p>
                <p className="text-[15px] leading-7 text-muted-foreground">{line.meaning[activeDialect].line}</p>
              </div>
            ) : (
              <p className="text-[15px] leading-7 text-muted-foreground">اضغط الكلمة التي تحتها خط لترى معناها بلهجتك.</p>
            )}
          </div>

          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="min-h-12 gap-2" onClick={() => void hear()}>
              <Volume2 className="h-4 w-4" aria-hidden />
              اسمعها
            </Button>
            <Button className="min-h-12 flex-1 gap-2" onClick={() => (shown ? go(step + 1) : setShown(true))}>
              {shown ? "التالي" : "أظهر المعنى"}
              {shown && <IconNext className="h-4 w-4" aria-hidden />}
            </Button>
          </div>
          {silent && <p role="status" className="mt-2 text-[13px] leading-5 text-muted-foreground">لا يوجد صوت إنجليزي على هذا الجهاز.</p>}
        </>
      ) : (
        <>
          <p className="mt-6 text-[15px] leading-7 text-muted-foreground">ماذا تعني هذه العبارة؟</p>
          <p lang="en" dir="ltr" className="font-english text-[32px] font-extrabold leading-[1.4] tracking-[-0.03em]">{asked.phrase}</p>
          <div className="mt-4 grid gap-2">
            {DEMO_LINES.map((option, i) => {
              const answer = picked !== null && option === asked;
              const wrong = picked === i && !answer;
              return (
                <button
                  key={option.phrase}
                  type="button"
                  disabled={picked !== null}
                  onClick={() => setPicked(i)}
                  className={cn(
                    "flex min-h-12 items-center justify-between rounded-2xl px-4 text-start text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    answer ? "bg-success text-success-foreground" : wrong ? "bg-destructive text-destructive-foreground" : "bg-muted",
                  )}
                >
                  <span data-no-translate>{option.meaning[activeDialect].phrase}</span>
                  {answer && <Check className="h-5 w-5" aria-hidden />}
                  {wrong && <X className="h-5 w-5" aria-hidden />}
                </button>
              );
            })}
          </div>
          <div aria-live="polite">
            {picked !== null && (
              <>
                <p className="mt-4 text-[15px] leading-7">
                  {right
                    ? "صحيح. في التطبيق تعود إليك العبارة قبل أن تنساها."
                    : "ليست هذه، والإجابة أعلاه. في التطبيق تعود إليك العبارة حتى تثبت."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button className="min-h-12 flex-1" onClick={() => navigate(JOIN_PATH)}>أنشئ حساباً لتكمل</Button>
                  <Button variant="outline" className="min-h-12" onClick={() => go(0)}>من البداية</Button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
