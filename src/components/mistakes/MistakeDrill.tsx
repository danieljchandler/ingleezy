import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArabicKeyboardHint } from "@/components/shared/ArabicKeyboardHint";
import { Check, X } from "lucide-react";
import { SpeakEnglish } from "@/components/shared/SpeakEnglish";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRecordMistakeDrill } from "@/hooks/useMistakeDrill";
import { cn } from "@/lib/utils";
import {
  type DrillCard,
  type DrillChoice,
  type DrillResult,
  isRightAnswer,
} from "../../../supabase/functions/_shared/mistakeDrillCore";

interface MistakeDrillProps {
  cards: DrillCard[];
  dialect: string;
  onClose: () => void;
}

type Step = { card: DrillCard; ask: "notice" | "produce" };

/**
 * A short drill over the learner's own mistakes: first tell right from wrong
 * on all of them, then write each one. The writing comes a few questions after
 * the answer was on screen, and only the first written answer counts.
 */
export function MistakeDrill({ cards, dialect, onClose }: MistakeDrillProps) {
  const [steps] = useState<Step[]>(() => [
    ...cards.filter((card) => card.choices.length > 0).map((card): Step => ({ card, ask: "notice" })),
    ...cards.map((card): Step => ({ card, ask: "produce" })),
  ]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<DrillResult[]>([]);
  const record = useRecordMistakeDrill(dialect);
  const done = index >= steps.length;

  // Sent once, at the end or when the learner leaves in the middle.
  const { mutate } = record;
  const pending = useRef<DrillResult[]>([]);
  pending.current = results;
  const sent = useRef(false);
  const send = useRef(() => {});
  send.current = () => {
    if (sent.current || pending.current.length === 0) return;
    sent.current = true;
    mutate(pending.current);
  };
  useEffect(() => {
    if (done) send.current();
  }, [done]);
  useEffect(() => () => send.current(), []);

  // A new question starts where a screen reader, and a phone, will find it.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (index === 0) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [index]);

  if (done) {
    return (
      <DrillSummary
        cards={cards}
        results={results}
        headingRef={heading}
        saving={record.isPending}
        failed={record.isError}
        onRetry={() => mutate(results)}
        onClose={onClose}
      />
    );
  }

  const { card, ask } = steps[index];
  const next = () => setIndex(index + 1);
  const position = `${index + 1}/${steps.length}`;

  return (
    <section aria-label="تدريب على أخطائك" className="pb-6">
      <div className="mb-5 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="تقدّم التدريب"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={index + 1}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/15"
        >
          <div className="h-full rounded-full bg-foreground" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
        </div>
        <span dir="ltr" className="font-english text-sm tabular-nums text-muted-foreground">
          {position}
        </span>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="أنهِ التدريب" title="أنهِ التدريب">
          <X aria-hidden />
        </Button>
      </div>
      {ask === "notice" ? (
        <NoticeStep key={index} card={card} headingRef={heading} onNext={next} />
      ) : (
        <ProduceStep
          key={index}
          card={card}
          headingRef={heading}
          onAnswer={(answer) => setResults((r) => [...r, { target: card.target, answer }])}
          onNext={next}
        />
      )}
    </section>
  );
}

type HeadingRef = React.RefObject<HTMLHeadingElement>;

const Prompt = ({ title, card, headingRef }: { title: string; card: DrillCard; headingRef: HeadingRef }) => (
  <>
    <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold leading-6 text-muted-foreground outline-none">
      {title}
    </h2>
    <p data-no-translate className="mt-1 text-2xl font-semibold leading-10 text-foreground">
      <bdi dir="rtl">{card.meaning}</bdi>
    </p>
    {card.situation && (
      <p data-no-translate className="mt-1 text-[15px] leading-7 text-muted-foreground">
        <bdi dir="rtl">{card.situation}</bdi>
      </p>
    )}
  </>
);

/** Right or not, then why. The learner's own words are what is explained. */
const Verdict = ({ right, children, why }: { right: boolean; children?: ReactNode; why: string | null }) => (
  <div className={cn("mt-5 border-s-4 ps-4", right ? "border-success" : "border-destructive")}>
    <p className={cn("flex items-center gap-2 text-base font-semibold leading-7", right ? "text-success-ink" : "text-foreground")}>
      {right ? <Check className="h-5 w-5 shrink-0" aria-hidden /> : <X className="h-5 w-5 shrink-0 text-destructive" aria-hidden />}
      {right ? "صحيح" : "ليست صحيحة"}
    </p>
    {children}
    {why && (
      <p data-no-translate className="mt-1 text-[15px] leading-7 text-foreground">
        <bdi dir="rtl">{why}</bdi>
      </p>
    )}
  </div>
);

function NoticeStep({ card, headingRef, onNext }: { card: DrillCard; headingRef: HeadingRef; onNext: () => void }) {
  const [picked, setPicked] = useState<DrillChoice | null>(null);
  return (
    <div>
      <Prompt title="أيّها الصحيح؟" card={card} headingRef={headingRef} />
      <div className="mt-5 grid gap-2">
        {card.choices.map((choice) => {
          const right = picked !== null && choice.correct;
          const wrong = choice === picked && !choice.correct;
          return (
            <button
              key={choice.text}
              type="button"
              disabled={picked !== null}
              aria-pressed={choice === picked}
              onClick={() => setPicked(choice)}
              className={cn(
                "flex min-h-14 flex-col justify-center rounded-2xl border-2 border-border bg-card px-4 py-2.5 text-start text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                picked === null && "transition-colors hover:border-foreground/40",
                right && "border-success",
                wrong && "border-destructive",
                picked !== null && !right && !wrong && "text-muted-foreground",
              )}
            >
              <span dir="ltr" lang="en" className="flex w-full items-center justify-between gap-3 font-english text-lg leading-7">
                <span className="text-start [overflow-wrap:anywhere]">{choice.text}</span>
                {right && <Check className="h-5 w-5 shrink-0 text-success-ink" aria-hidden />}
                {wrong && <X className="h-5 w-5 shrink-0 text-destructive" aria-hidden />}
              </span>
              {/* Only once it is answered: before that it gives the question away. */}
              {picked !== null && choice.yours && <span className="text-xs leading-5 text-muted-foreground">هذا ما كتبته أو قلته</span>}
            </button>
          );
        })}
      </div>
      <div role="status">{picked && <Verdict right={picked.correct} why={card.why} />}</div>
      {picked && (
        <Button size="lg" className="mt-6 w-full" onClick={onNext} autoFocus>
          التالي
        </Button>
      )}
    </div>
  );
}

const PRODUCE_TITLE = {
  gap: "أكمل الفراغ",
  build: "رتّب الكلمات",
  type: "اكتبها بالإنجليزية",
} as const;

interface ProduceStepProps {
  card: DrillCard;
  headingRef: HeadingRef;
  onAnswer: (answer: string) => void;
  onNext: () => void;
}

function ProduceStep({ card, headingRef, onAnswer, onNext }: ProduceStepProps) {
  const [text, setText] = useState("");
  /** Tiles by position, so a word that is there twice can be used twice. */
  const [placed, setPlaced] = useState<number[]>([]);
  const [answer, setAnswer] = useState<string | null>(null);
  const answered = answer !== null;
  const tiles = useMemo(() => card.tiles ?? [], [card.tiles]);

  const draft =
    card.produce === "build"
      ? placed.map((i) => tiles[i]).join(" ")
      : card.produce === "gap" && card.gap
        ? [card.gap.before, text.trim(), card.gap.after].filter(Boolean).join(" ")
        : text.trim();
  const ready = card.produce === "build" ? placed.length === tiles.length : text.trim() !== "";
  const right = answered && isRightAnswer(answer, card.target, card.kind);

  const check = (event: FormEvent) => {
    event.preventDefault();
    if (answered || !ready) return;
    setAnswer(draft);
    onAnswer(draft);
  };

  const field = {
    value: text,
    disabled: answered,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setText(event.target.value),
    dir: "ltr",
    lang: "en",
    autoCapitalize: "none",
    autoCorrect: "off",
    autoComplete: "off",
    spellCheck: false,
    maxLength: 200,
  } as const;

  return (
    <form onSubmit={check}>
      <Prompt title={PRODUCE_TITLE[card.produce]} card={card} headingRef={headingRef} />

      {card.produce === "gap" && card.gap && (
        <div dir="ltr" lang="en" className="mt-5 flex flex-wrap items-center justify-start gap-x-2 gap-y-2 font-english text-xl leading-9">
          {card.gap.before && <span>{card.gap.before}</span>}
          <Input {...field} aria-label="الكلمة الناقصة" className="h-12 w-36 rounded-xl border-2 text-center font-english text-xl" />
          {card.gap.after && <span>{card.gap.after}</span>}
        </div>
      )}

      {card.produce === "type" && (
        <Input {...field} aria-label="إجابتك بالإنجليزية" className="mt-5 h-14 rounded-2xl border-2 text-start font-english text-xl" />
      )}

      {card.produce !== "build" && !answered && <ArabicKeyboardHint value={text} onFix={setText} />}

      {card.produce === "build" && (
        <>
          <div
            dir="ltr"
            role="group"
            aria-label="جملتك"
            className="mt-5 flex min-h-[72px] flex-wrap content-center gap-2 border-b-2 border-foreground/70 py-3"
          >
            {placed.map((tile, at) => (
              <TileButton key={tile} disabled={answered} onClick={() => setPlaced(placed.filter((_, i) => i !== at))}>
                {tiles[tile]}
              </TileButton>
            ))}
          </div>
          {!answered && (
            <div dir="ltr" role="group" aria-label="الكلمات" className="mt-4 flex min-h-12 flex-wrap gap-2">
              {tiles.map((word, tile) =>
                placed.includes(tile) ? null : (
                  <TileButton key={tile} onClick={() => setPlaced([...placed, tile])}>
                    {word}
                  </TileButton>
                ),
              )}
            </div>
          )}
        </>
      )}

      <div role="status">
        {answered && (
          <Verdict right={right} why={right ? null : card.why}>
            {/* The whole sentence either way: a filled gap is worth reading as a line. */}
            <span className="flex items-center gap-1">
              <span dir="ltr" lang="en" className="font-english text-xl font-semibold leading-9 text-foreground [overflow-wrap:anywhere]">
                {card.target}
              </span>
              <SpeakEnglish text={card.target} label="اسمعها منطوقة صحيحاً" />
            </span>
          </Verdict>
        )}
      </div>

      {answered ? (
        <Button key="next" type="button" size="lg" className="mt-6 w-full" onClick={onNext} autoFocus>
          التالي
        </Button>
      ) : (
        <Button key="check" type="submit" size="lg" className="mt-6 w-full" disabled={!ready}>
          تحقّق
        </Button>
      )}
    </form>
  );
}

const TileButton = ({ children, onClick, disabled }: { children: string; onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    lang="en"
    className="min-h-11 min-w-11 rounded-xl border-2 border-border bg-card px-3 font-english text-lg text-foreground transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
  >
    {children}
  </button>
);

interface DrillSummaryProps {
  cards: DrillCard[];
  results: DrillResult[];
  headingRef: HeadingRef;
  saving: boolean;
  failed: boolean;
  onRetry: () => void;
  onClose: () => void;
}

function DrillSummary({ cards, results, headingRef, saving, failed, onRetry, onClose }: DrillSummaryProps) {
  const marks = cards.map((card) => {
    const answer = results.find((r) => r.target === card.target)?.answer ?? "";
    return { card, right: isRightAnswer(answer, card.target, card.kind) };
  });
  const score = `${marks.filter((m) => m.right).length}/${cards.length}`;
  const cleared = marks.some((m) => m.right);

  return (
    <section aria-labelledby="drill-done" className="pb-6">
      <h2 ref={headingRef} id="drill-done" tabIndex={-1} className="font-heading text-title text-foreground outline-none">
        انتهى التدريب
      </h2>
      <p className="mt-1 text-base leading-7 text-foreground">
        <span>كتبتها صحيحة</span>{" "}
        <bdi dir="ltr" className="font-english font-semibold tabular-nums">
          {score}
        </bdi>
      </p>
      <ul className="mt-4 border-t border-border">
        {marks.map(({ card, right }) => (
          <li key={card.target} className="flex min-h-14 items-center justify-between gap-4 border-b border-border py-2">
            <span className="min-w-0">
              <span dir="ltr" lang="en" className="block text-start font-english text-lg font-semibold leading-7 [overflow-wrap:anywhere]">
                {card.target}
              </span>
              <span data-no-translate className="block text-sm leading-6 text-muted-foreground">
                {card.meaning}
              </span>
            </span>
            {right ? (
              <Check className="h-5 w-5 shrink-0 text-success-ink" role="img" aria-label="صحيح" />
            ) : (
              <X className="h-5 w-5 shrink-0 text-destructive" role="img" aria-label="ليست صحيحة" />
            )}
          </li>
        ))}
      </ul>
      {failed ? (
        <div role="alert" className="mt-4">
          <p className="text-[15px] leading-7 text-foreground">لم نتمكّن من حفظ النتيجة.</p>
          <Button variant="outline" className="mt-2" onClick={onRetry}>
            حاول مرة أخرى
          </Button>
        </div>
      ) : (
        <p role="status" className="mt-4 text-[15px] leading-7 text-muted-foreground">
          {saving ? "نحفظ النتيجة…" : cleared ? "ما كتبته صحيحاً خرج من قائمة أخطائك." : "ستبقى في قائمتك لتعيدها لاحقاً."}
        </p>
      )}
      <Button size="lg" className="mt-6 w-full" onClick={onClose}>
        تم
      </Button>
    </section>
  );
}
