import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Composer } from "@/components/assistant/Composer";
import { WordRow } from "@/components/caption";
import { CHIP } from "@/components/ask/chip";
import { RouteTabs } from "@/components/play/RouteTabs";
import TranslateMode from "@/components/ask/TranslateMode";
import HowDoISayMode from "@/components/ask/HowDoISayMode";
import CultureGuideMode from "@/components/ask/CultureGuideMode";
import SavedMode from "@/components/ask/SavedMode";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { PAGE_HINTS } from "@/lib/pageHints";
import {
  ASK_MODES,
  LENS_CHIPS,
  hasArabicScript,
  lensQuery,
  modeForQuery,
  type AskMode,
} from "@/lib/askMode";

interface AskProps {
  /** Which mode the address presets. `/ask` itself has none and waits for a question. */
  mode?: AskMode;
}

/** What a question handed from one address to another carries in router state. */
export interface AskHandoff {
  askQuery?: string;
}

const MODE_SUMMARY: Record<AskMode, string> = {
  say: "How do I say: the natural English for something the learner wrote in Arabic, a situation, or a pasted chat.",
  translate: "Translate: a sentence-by-sentence breakdown of English text in the learner's dialect.",
  culture: "Culture: a chat about etiquette and what is polite in English-speaking countries.",
  saved: "Saved: the translations the learner kept.",
};

const MODE_HINT: Record<AskMode, (typeof PAGE_HINTS)[string]> = {
  say: PAGE_HINTS["how-do-i-say"],
  translate: PAGE_HINTS.translate,
  culture: PAGE_HINTS["culture-guide"],
  saved: PAGE_HINTS.ask,
};

/** Tabs as RouteTabs takes them: each mode is the address it always had. */
const TABS = ASK_MODES.map((spec) => ({ id: spec.mode, label: spec.label, to: spec.to }));

/**
 * Ask: one page for the four ways a learner asks about English.
 *
 * `/ask`, `/how-do-i-say`, `/translate`, `/culture-guide` and
 * `/translate/saved` all render this page; the address chooses the mode.
 *
 * A question moves between modes as a navigation, never as hidden state: the
 * box on `/ask` and the chip under an answer both go to the mode's own address
 * with the question in router state. So the address always names the mode on
 * screen, and each address keeps its own sign-in gate.
 */
const Ask = ({ mode }: AskProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const [entry, setEntry] = useState("");
  const [answered, setAnswered] = useState<string | null>(null);

  // The question handed over. Kept here because the router state is cleared
  // below, and numbered because the assistant can hand over another while this
  // page is already open: each one starts its mode afresh.
  const handed = (location.state as AskHandoff | null)?.askQuery;
  const [seed, setSeed] = useState<{ query?: string; id: number }>({ query: handed, id: 0 });
  useEffect(() => {
    if (handed === undefined) return;
    setSeed((prev) => (prev.query === handed && prev.id === 0 ? prev : { query: handed, id: prev.id + 1 }));
    // A reload should not ask the same question again.
    navigate(location.pathname, { replace: true, state: null });
  }, [handed, navigate, location.pathname]);

  // What the tutor can see before a mode has anything of its own to say.
  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Ask",
        summary:
          "One page for asking about English: how to say something from Arabic, what an English text means, and what is polite where.",
        content: mode ? `Open mode: ${MODE_SUMMARY[mode]}` : "No mode chosen yet; the learner has not asked anything.",
      }),
      [mode],
    ),
  );

  const go = (next: AskMode, query: string) => {
    const spec = ASK_MODES.find((s) => s.mode === next);
    if (!spec) return;
    const state: AskHandoff = { askQuery: query };
    navigate(spec.to, { state });
  };

  const submitEntry = () => {
    const query = entry.trim();
    if (!query) return;
    go(modeForQuery(query), query);
  };

  // Translate is behind sign-in and the sign-in page does not carry a question
  // through, so a visitor is told before they type into a wall.
  const entryHint = !entry.trim()
    ? "اكتب بالعربية لتعرف كيف تقولها بالإنجليزية، أو الصق نصاً إنجليزياً لتفهمه."
    : hasArabicScript(entry)
      ? "عربي: ستحصل على الطريقة الطبيعية لقوله بالإنجليزية."
      : isAuthenticated
        ? "إنجليزي: ستحصل على شرح جملة بجملة بلهجتك."
        : "إنجليزي: الشرح جملة بجملة يتطلب تسجيل الدخول.";

  // The culture lens is a signed-in chat; a visitor would lose the question at
  // its sign-in screen, so the chip is not offered to them.
  const showChips = isAuthenticated && answered !== null && (mode === "translate" || mode === "say");
  const chips = LENS_CHIPS.filter((chip) => chip.mode !== mode);

  return (
    <AppShell>
      <PageHeader title="اسأل" section="أدوات" word="Ask" hint={mode ? MODE_HINT[mode] : PAGE_HINTS.ask} />

      <RouteTabs label="ما الذي تسأل عنه" tabs={TABS} active={mode ?? null} />

      {mode === undefined && (
        <Composer
          size="page"
          value={entry}
          onValueChange={setEntry}
          onSubmit={submitEntry}
          placeholder="اسأل بالعربية أو بالإنجليزية…"
          label="سؤالك"
          sendLabel="اسأل"
          maxLength={4200}
        >
          {entryHint}
        </Composer>
      )}
      {mode === undefined && (
        <div className="mt-6 border-t border-foreground/70">
          <WordRow to="/conversation" title="كلّم المعلّم" subtitle="مكالمة بالإنجليزية عن موضوع تختاره" word="Call" />
          {isAuthenticated && (
            <WordRow to="/saved-chats" title="المحادثات السابقة" subtitle="أكمل ما بدأته مع المعلّم" word="Chats" />
          )}
        </div>
      )}

      {mode === "say" && <HowDoISayMode key={seed.id} initialQuery={seed.query} onAnswered={setAnswered} />}
      {mode === "translate" && <TranslateMode key={seed.id} initialQuery={seed.query} onAnswered={setAnswered} />}
      {mode === "culture" && <CultureGuideMode key={seed.id} initialQuery={seed.query} />}
      {mode === "saved" && <SavedMode />}

      {showChips && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <p className="text-[13px] text-muted-foreground">انظر إليها من زاوية أخرى</p>
          {chips.map((chip) => (
            <button
              key={chip.mode}
              type="button"
              onClick={() => go(chip.mode, lensQuery(chip.mode, answered ?? ""))}
              className={CHIP}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}
    </AppShell>
  );
};

export default Ask;
