import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Clapperboard,
  Dumbbell,
  FileText,
  Languages,
  LayoutGrid,
  Quote,
  Sparkles,
  X,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { AssistantSeed } from "@/contexts/AiAssistantContext";
import type { PageAiContext, PageAiPayload } from "@/lib/pageAiContext";
import { cn } from "@/lib/utils";

/**
 * Shows the learner what the assistant is looking at, so the panel never asks
 * about a page they can't see. Collapsed it still carries the material itself
 * (the subtitle, the sentence, the word) rather than a page title; expanded it
 * adds the translation and the surrounding page content.
 *
 * The body updates live — pages republish their context as the video advances
 * or the scene changes — so at the peek height this mirrors what's on screen
 * above the sheet.
 */

type ContextKind = PageAiContext["kind"] | "sentence";

const KIND_META: Record<ContextKind, { icon: typeof Quote; label: string }> = {
  sentence: { icon: Quote, label: "جملة" },
  video: { icon: Clapperboard, label: "في هذا المقطع" },
  story: { icon: BookOpen, label: "في هذه القصة" },
  passage: { icon: FileText, label: "في هذا النص" },
  drill: { icon: Dumbbell, label: "في هذا التمرين" },
  word: { icon: Languages, label: "هذه الكلمة" },
  phrase: { icon: Sparkles, label: "هذه العبارة" },
  page: { icon: LayoutGrid, label: "في هذه الصفحة" },
};

const KEY =
  "grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-11 coarse:w-11";

interface AskAiContextCardProps {
  seed: AssistantSeed | null;
  payload: PageAiPayload;
  /** The registered page kind, if any — `payload` deliberately doesn't carry it. */
  pageKind?: PageAiContext["kind"];
  onClearSeed: () => void;
}

export function AskAiContextCard({ seed, payload, pageKind, onClearSeed }: AskAiContextCardProps) {
  // Open by default whenever there's real material to show; a bare page title
  // isn't worth the vertical space at the peek height.
  const hasDetail = !!seed || !!payload.content;
  const [open, setOpen] = useState(hasDetail);

  const kind: ContextKind = seed ? "sentence" : (pageKind ?? "page");
  const { icon: Icon, label } = KIND_META[kind];

  // The English is the line being studied, so it is what the card is about.
  // Bridged Hakiya clips have no English half, and for those the Arabic is the
  // line rather than the gloss — hence the fallback rather than a blank.
  const seedPrimary = seed?.english || seed?.arabic;
  const seedIsEnglish = !!seed?.english;
  const preview = seedPrimary ?? payload.content ?? payload.title;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="rounded-2xl bg-muted py-1 pe-1 ps-3">
        <div className="flex items-center gap-1.5">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="shrink-0 text-xs text-muted-foreground">
            {label}
          </span>
          {/* Expanded, the body already shows this in full — repeating a
              truncated copy in the header just reads as a duplicate. */}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              seed && (seedIsEnglish ? "font-english" : "text-start font-arabic"),
            )}
            dir={seed && !seedIsEnglish ? "rtl" : "auto"}
            title={preview}
          >
            {open ? "" : preview}
          </span>
          {seed && (
            <button
              type="button"
              aria-label="امسح سياق الجملة"
              onClick={onClearSeed}
              className={KEY}
            >
              <X className="h-4 w-4" />
            </button>
          )}
          {hasDetail && (
            <CollapsibleTrigger asChild>
              <button
                type="button"
                aria-label={open ? "أخفِ السياق" : "أظهر السياق"}
                className={KEY}
              >
                <ChevronDown
                  className={cn("h-4 w-4 transition-transform duration-200", open && "rotate-180")}
                />
              </button>
            </CollapsibleTrigger>
          )}
        </div>

        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
          <div className="space-y-1 pb-2 pe-2">
            {seed && (
              <>
                {/* The line first, its help underneath — the same order the
                    reader, the transcript and the phrase card all use. */}
                <p
                  className={cn(
                    "text-[15px] leading-relaxed text-foreground",
                    seedIsEnglish ? "font-english" : "font-arabic",
                  )}
                  dir={seedIsEnglish ? "ltr" : "rtl"}
                >
                  {seedPrimary}
                </p>
                {seedIsEnglish && seed.arabic && (
                  <p className="font-arabic text-xs text-muted-foreground" dir="rtl">
                    {seed.arabic}
                  </p>
                )}
              </>
            )}
            {payload.content && (
              <p
                dir="auto"
                // Capped: a reading passage publishes up to 1500 chars of content.
                className="max-h-24 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-muted-foreground"
              >
                {payload.content}
              </p>
            )}
            {!seed && !payload.content && payload.summary && (
              <p className="text-xs text-muted-foreground">{payload.summary}</p>
            )}
            <p className="truncate text-xs text-muted-foreground">{payload.title}</p>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
