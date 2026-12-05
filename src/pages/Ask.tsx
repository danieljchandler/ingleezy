import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MessageCircleQuestion } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PageCorner } from "@/components/shell/PageCorner";
import { InfoHint } from "@/components/InfoHint";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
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

/** Tabs as RouteTabs takes them: each mode is the address it always had. */
const TABS = ASK_MODES.map((spec) => ({ id: spec.mode, label: spec.label, to: spec.to }));

/**
 * Ask: one page for the four ways a learner asks about English.
 *
 * `/ask`, `/how-do-i-say`, `/translate`, `/culture-guide` and
 * `/translate/saved` all render this page; the address chooses the mode. The
 * bodies are the pages they used to be, minus their own shell, so their
 * edge-function calls are untouched.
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

  // The question handed over, read once: clearing the router state below must
  // not take it away from the body that is already answering it.
  const [seed] = useState(() => (location.state as AskHandoff | null)?.askQuery);
  const [entry, setEntry] = useState("");
  const [answered, setAnswered] = useState<string | null>(null);

  // A reload should not ask the same question again.
  useEffect(() => {
    if (seed !== undefined) navigate(location.pathname, { replace: true, state: null });
    // Once, on mount: the seed is captured above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    <AppShell compact={mode === "culture"}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <MessageCircleQuestion className="h-7 w-7 text-primary" />
          اسأل
          <InfoHint {...PAGE_HINTS.ask} size="md" />
        </h1>
        <PageCorner />
      </div>

      <RouteTabs label="ما الذي تسأل عنه" tabs={TABS} active={mode ?? null} />

      {mode === undefined && (
        <Card className="mb-5">
          <CardContent className="space-y-3 p-4">
            <Textarea
              dir="auto"
              value={entry}
              onChange={(e) => setEntry(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitEntry();
                }
              }}
              placeholder="اسأل بالعربية أو بالإنجليزية…"
              aria-label="سؤالك"
              className="min-h-[110px] resize-none text-base leading-relaxed"
              maxLength={4200}
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">{entryHint}</p>
              <Button onClick={submitEntry} disabled={!entry.trim()}>
                اسأل
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {mode === "say" && <HowDoISayMode initialQuery={seed} onAnswered={setAnswered} />}
      {mode === "translate" && <TranslateMode initialQuery={seed} onAnswered={setAnswered} />}
      {mode === "culture" && <CultureGuideMode initialQuery={seed} />}
      {mode === "saved" && <SavedMode />}

      {showChips && (
        <div className="mt-6 border-t border-border/50 pt-4">
          <p className="mb-2 text-xs text-muted-foreground">انظر إليها من زاوية أخرى</p>
          <div className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button
                key={chip.mode}
                type="button"
                onClick={() => go(chip.mode, lensQuery(chip.mode, answered ?? ""))}
                className="rounded-full border border-border px-3 py-1.5 text-xs transition-colors hover:border-primary/40"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
};

export default Ask;
