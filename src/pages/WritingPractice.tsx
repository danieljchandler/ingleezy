import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hasArabicLetters } from "@/lib/arabicKeys";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { SpeakButton } from "@/components/shared/SpeakButton";
import { PageCorner } from "@/components/shell/PageCorner";
import { SoundAudioButton } from "@/components/sounds/SoundAudioButton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useDialect } from "@/contexts/DialectContext";
import { supabase } from "@/integrations/supabase/client";
import { chromeDir } from "@/lib/interfaceLanguage";
import { labelForKind } from "@/lib/mistakes";
import {
  buildDrill,
  keystrokeMatches,
  scoreDrill,
  SPELLING_STAGES,
  type DrillItem,
} from "@/lib/typingDrills";
import { cn } from "@/lib/utils";

/**
 * Written production (C3) — the fourth skill.
 *
 * Two halves. "Write": reply in ENGLISH to an incoming English text message
 * and get the reply corrected, with each mistake explained in the learner's
 * dialect (and quietly fed into the weak-set loop the rest of the app drills
 * from). "Spelling": hear a word and type it.
 */

interface WritingPrompt {
  scenario_arabic: string;
  message_english: string;
  message_arabic: string;
}

interface Correction {
  original: string;
  corrected: string;
  kind: string;
  explanation: string;
}

interface WritingReview {
  understandable: boolean;
  verdict_arabic: string;
  corrected_english: string;
  corrected_arabic: string;
  corrections: Correction[];
  tips?: string[];
}

const MAX_CHARS = 600;

// ── Write tab ────────────────────────────────────────────────────────────────

const WriteTab = () => {
  const { activeDialect } = useDialect();
  const [prompt, setPrompt] = useState<WritingPrompt | null>(null);
  const [promptLoading, setPromptLoading] = useState(true);
  const [showGloss, setShowGloss] = useState(false);
  const [text, setText] = useState("");
  const [review, setReview] = useState<WritingReview | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPrompt = useCallback(async () => {
    setPromptLoading(true);
    setReview(null);
    setText("");
    setShowGloss(false);
    const { data, error } = await supabase.functions.invoke("writing-coach", {
      body: { action: "prompt", dialect: activeDialect },
    });
    if (!error && data?.prompt?.message_english) {
      setPrompt(data.prompt as WritingPrompt);
    } else {
      setPrompt(null);
      const message = (data as { message?: string } | null)?.message;
      if (message) toast.error(message);
    }
    setPromptLoading(false);
  }, [activeDialect]);

  useEffect(() => {
    void loadPrompt();
  }, [loadPrompt]);

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("writing-coach", {
      body: {
        action: "review",
        dialect: activeDialect,
        text: trimmed,
        promptEnglish: prompt?.message_english ?? "",
      },
    });
    setBusy(false);
    if (error || !data?.review) {
      const message = (data as { message?: string } | null)?.message;
      toast.error(message ?? "تعذّرت المراجعة — حاول مرة أخرى.");
      return;
    }
    setReview(data.review as WritingReview);
  };

  const isShort = text.length < MAX_CHARS * 0.8;

  return (
    <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-10">
      <div className="space-y-5">
        {promptLoading ? (
          <p role="status" className="flex min-h-24 items-center gap-2 text-[15px] text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            نجلب لك رسالة لترد عليها…
          </p>
        ) : prompt ? (
          <div>
            <p dir="rtl" lang="ar" data-no-translate className="text-[13px] leading-5 text-muted-foreground">{prompt.scenario_arabic}</p>
            <div data-no-translate dir="ltr" className="mt-2 w-fit max-w-[92%] rounded-[22px] rounded-es-md bg-card px-4 py-3">
              <p lang="en" className="font-english text-lg leading-7">{prompt.message_english}</p>
              {showGloss && (
                <p dir="rtl" lang="ar" className="mt-2 border-t border-border pt-2 font-arabic text-[15px] leading-7 text-muted-foreground">{prompt.message_arabic}</p>
              )}
            </div>
            <div className="flex items-center">
              <SpeakButton text={prompt.message_english} label="استمع إلى الرسالة" className="-ms-3" />
              <button
                type="button"
                className="min-h-11 px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setShowGloss((s) => !s)}
              >
                {showGloss ? "أخفِ الترجمة" : "أظهر الترجمة"}
              </button>
              <Button variant="ghost" className="ms-auto" onClick={() => void loadPrompt()} disabled={busy}>
                <RefreshCw /> سؤال جديد
              </Button>
            </div>
          </div>
        ) : (
          <div role="alert" className="border-b border-border pb-4">
            <p className="text-[15px] font-semibold leading-7">تعذّر جلب رسالة</p>
            <p className="text-sm leading-6 text-muted-foreground">
              اكتب أي شيء بالإنجليزية وسنصحّحه لك على أي حال.
            </p>
            <Button variant="outline" className="mt-3" onClick={() => void loadPrompt()} disabled={busy}>
              حاول مرة أخرى
            </Button>
          </div>
        )}

        <div>
          <Textarea
            dir="ltr"
            lang="en"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
            placeholder="اكتب ردك بالإنجليزية هنا…"
            aria-label="ردك بالإنجليزية"
            className="min-h-36 font-english text-lg leading-7 placeholder:text-end"
            disabled={busy}
          />
          <p dir="ltr" className={cn("mt-1 h-5 text-xs tabular-nums text-muted-foreground", isShort && "invisible")}>
            {text.length}/{MAX_CHARS}
          </p>
          <Button size="lg" className="mt-1 w-full" onClick={() => void submit()} disabled={busy || !text.trim()}>
            {busy && <Loader2 className="animate-spin" />}
            صحّح لي
          </Button>
        </div>
      </div>

      {review ? (
        <section aria-label="التصحيح" className="mt-8 lg:mt-0">
          <p dir="rtl" lang="ar" data-no-translate className="text-[17px] font-semibold leading-8">{review.verdict_arabic}</p>
          <div data-no-translate className="mt-3 rounded-3xl bg-success px-4 py-4 text-success-foreground">
            <p dir="ltr" lang="en" className="font-english text-lg font-semibold leading-7">{review.corrected_english}</p>
            <p dir="rtl" lang="ar" className="mt-1 font-arabic text-[15px] leading-7">{review.corrected_arabic}</p>
          </div>
          <div className="flex justify-end">
            <SpeakButton text={review.corrected_english} label="استمع إلى الجملة المصحّحة" />
          </div>

          {review.corrections.length === 0 ? (
            <p className="text-[15px] leading-7">لا يوجد ما نصحّحه، فكتابتك طبيعية.</p>
          ) : (
            <ul className="border-t border-border">
              {review.corrections.map((c, i) => (
                <li key={i} className="border-b border-border py-3">
                  <p dir="ltr" lang="en" data-no-translate className="font-english text-[17px] leading-7">
                    <del className="text-destructive decoration-1">{c.original}</del>
                    <span className="mx-2 text-muted-foreground" aria-hidden>→</span>
                    <ins className="font-semibold text-success no-underline">{c.corrected}</ins>
                  </p>
                  <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{labelForKind(c.kind)}</p>
                  <p dir="rtl" lang="ar" data-no-translate className="mt-1 font-arabic text-[15px] leading-7">{c.explanation}</p>
                </li>
              ))}
            </ul>
          )}

          {(review.tips?.length ?? 0) > 0 && (
            <ul dir="rtl" lang="ar" data-no-translate className="mt-3 list-disc space-y-1 ps-5 text-[15px] leading-7 text-muted-foreground">
              {review.tips!.map((tip, i) => <li key={i}>{tip}</li>)}
            </ul>
          )}
        </section>
      ) : (
        // Beside the box on a wide screen; on a phone the correction simply appears under it.
        <p className="hidden border-t border-border pt-3 text-[15px] leading-7 text-muted-foreground lg:block">
          هنا يظهر التصحيح، وشرح كل خطأ بلهجتك.
        </p>
      )}
    </div>
  );
};

// ── Spelling tab ─────────────────────────────────────────────────────────────
//
// Hear the word, type its spelling. See src/lib/typingDrills.ts for why English
// needs a spelling drill rather than a keyboard-layout one.

const BEST_KEY = "spelling-trainer-best";

function readBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

const SpellingTab = () => {
  const [stageIndex, setStageIndex] = useState(0);
  const [itemIndex, setItemIndex] = useState(0);
  const [inputValue, setInputValue] = useState("");
  const [typed, setTyped] = useState(0);
  const [errors, setErrors] = useState(0);
  const [flash, setFlash] = useState(false);
  const [arabicKeyboard, setArabicKeyboard] = useState(false);
  const [done, setDone] = useState(false);
  const [best, setBest] = useState<Record<string, number>>(() => readBest());
  const inputRef = useRef<HTMLInputElement>(null);
  /**
   * The pending "advance to the next word" timer, so a stage switch or an
   * unmount can cancel it. Without this, finishing a word and immediately
   * switching stages left the 400ms timeout to fire against the NEW stage's
   * freshly-reset state — using the OLD word's typed/error counts, since
   * that's what its closure captured — silently corrupting whichever stage
   * the learner had switched to. Unmounting mid-timeout is the same bug in
   * miniature: a `setState` on a component that's already gone.
   */
  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const drill = useMemo(() => buildDrill(stageIndex), [stageIndex]);
  const item: DrillItem | undefined = drill[itemIndex];
  const score = scoreDrill(typed, errors);

  const reset = useCallback((stage: number) => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setStageIndex(stage);
    setItemIndex(0);
    setInputValue("");
    setTyped(0);
    setErrors(0);
    setDone(false);
  }, []);

  const finish = useCallback((finalTyped: number, finalErrors: number) => {
    setDone(true);
    const accuracy = scoreDrill(finalTyped, finalErrors).accuracy;
    setBest((prev) => {
      const key = String(stageIndex);
      if ((prev[key] ?? 0) >= accuracy) return prev;
      const next = { ...prev, [key]: accuracy };
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(next));
      } catch {
        // Private mode: the run still works, the best just isn't remembered.
      }
      return next;
    });
  }, [stageIndex]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!item || done) return;
    const value = e.target.value.slice(0, item.target.length);
    // The keyboard is on Arabic: say so, and don't score it as misspelling.
    const onArabic = hasArabicLetters(value);
    setArabicKeyboard(onArabic);
    if (onArabic) return;

    // A character was added (not a backspace) — score it against the target.
    // Computed into locals rather than read back from state, which would
    // still hold the previous keystroke's value by the time this runs.
    let nextTyped = typed;
    let nextErrors = errors;
    if (value.length > inputValue.length) {
      const addedChar = value[value.length - 1];
      const expected = item.target[value.length - 1];
      nextTyped = typed + 1;
      if (!keystrokeMatches(addedChar, expected)) {
        nextErrors = errors + 1;
        setFlash(true);
        setTimeout(() => setFlash(false), 250);
      }
      setTyped(nextTyped);
      setErrors(nextErrors);
    }

    setInputValue(value);

    if (value.length === item.target.length) {
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        if (itemIndex + 1 >= drill.length) {
          finish(nextTyped, nextErrors);
        } else {
          setItemIndex((i) => i + 1);
          setInputValue("");
        }
      }, 400);
    }
  };

  if (done) {
    return (
      <ExerciseSummary
        titleAs="h2"
        title="أنهيت المرحلة!"
        figure={`${score.accuracy}%`}
        caption="دقة التهجئة"
        note={`كتبت ${score.typed} حرفاً، والأخطاء ${score.errors}.`}
        actions={
          <>
            <Button variant="outline" onClick={() => reset(stageIndex)}>إعادة</Button>
            {stageIndex + 1 < SPELLING_STAGES.length && (
              <Button onClick={() => reset(stageIndex + 1)}>المرحلة التالية</Button>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-12">
      <div role="group" aria-label="المراحل" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:block lg:border-t lg:border-border lg:px-0">
        {SPELLING_STAGES.map((stage) => {
          const on = stage.index === stageIndex;
          const bestScore = best[String(stage.index)];
          return (
            <button
              key={stage.index}
              type="button"
              aria-pressed={on}
              onClick={() => reset(stage.index)}
              className={cn(
                "flex min-h-14 shrink-0 flex-col justify-center rounded-2xl px-4 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                "lg:mt-1 lg:w-full",
                on ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted lg:bg-transparent",
              )}
            >
              <span lang="en" dir="ltr" data-no-translate className="whitespace-nowrap font-english text-[15px] font-semibold leading-6">{stage.title}</span>
              <span className="whitespace-nowrap text-xs leading-5 opacity-80">
                {bestScore === undefined ? `المرحلة ${stage.index + 1}` : `المرحلة ${stage.index + 1} · الأفضل ${bestScore}%`}
              </span>
            </button>
          );
        })}
      </div>

      {item ? (
        <div className="mt-6 lg:mt-0">
          <p className="flex justify-between text-[13px] leading-5 tabular-nums text-muted-foreground">
            <span dir="ltr">{itemIndex + 1} / {drill.length}</span>
            <span dir="ltr">{score.accuracy}%</span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-foreground/15" aria-hidden>
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${((itemIndex + 1) / drill.length) * 100}%` }} />
          </div>
          <div className="mt-8 flex flex-col items-center text-center">
            <SoundAudioButton text={item.display} size="lg" autoplay label="شغّل الكلمة" />
            <p data-no-translate lang="ar" dir="rtl" className="mt-4 font-arabic text-2xl font-semibold leading-9">{item.ar}</p>
            <input
              ref={inputRef}
              dir="ltr"
              lang="en"
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={inputValue}
              onChange={handleChange}
              aria-label="اكتب الكلمة"
              className={cn(
                "mt-4 h-16 w-full max-w-md rounded-3xl border-2 bg-card px-4 text-center font-english text-3xl font-semibold outline-none transition-colors",
                flash ? "border-destructive" : "border-input focus:border-foreground",
              )}
            />
            <p role={arabicKeyboard ? "alert" : undefined} className={cn("mt-3 text-[13px] leading-5", arabicKeyboard ? "font-semibold text-foreground" : "text-muted-foreground")}>
              {arabicKeyboard ? "لوحة المفاتيح على العربية. بدّلها إلى الإنجليزية." : "استمع إلى الكلمة ثم اكتب تهجئتها."}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-6 text-[15px] text-muted-foreground">لا يوجد تمرين لهذه المرحلة.</p>
      )}
    </div>
  );
};

// ── Page ─────────────────────────────────────────────────────────────────────

const WritingPractice = () => {
  return (
    <AppShell wide>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="كتابة"
        title="الكتابة"
        word="Write"
        subtitle="ردّ على رسالة بالإنجليزية ونصحّحها لك، أو تدرّب على التهجئة."
      />
      <Tabs dir={chromeDir()} defaultValue="write">
        <TabsList className="grid w-full grid-cols-2 md:max-w-md">
          <TabsTrigger value="write">اكتب</TabsTrigger>
          <TabsTrigger value="spelling">التهجئة</TabsTrigger>
        </TabsList>
        <TabsContent value="write" className="mt-6">
          <WriteTab />
        </TabsContent>
        <TabsContent value="spelling" className="mt-6">
          <SpellingTab />
        </TabsContent>
      </Tabs>
    </AppShell>
  );
};

export default WritingPractice;
