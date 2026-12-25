import { useMemo, useState } from "react";
import { Check, Loader2, MessageSquareQuote, Plus, X } from "lucide-react";
import { ChunkCoachSheet, type PracticePhrase } from "@/components/practice/ChunkCoachSheet";
import { cn } from "@/lib/utils";
import type { VocabItem } from "@/types/transcript";
import { chunkText, lineWords } from "@/lib/transcriptChunks";

interface ChunkCaptureProps {
  /** The English line as heard. */
  text: string;
  /** Its Arabic scaffold, kept as the card's sentence. */
  sentenceArabic?: string;
  /** Meaning of the phrase in the learner's Arabic, or null when none came back. */
  translate: (phrase: string) => Promise<string | null>;
  onSave: (item: VocabItem) => void | Promise<void>;
  onClose?: () => void;
}

/**
 * Pick a run of words on the current line and save it as one phrase.
 *
 * Tap the first word, then the last; a third tap starts again. Word taps on
 * the transcript save single words; this is for the chunk a learner should
 * recall whole ("on the other hand", "I'm about to").
 */
export function ChunkCapture({ text, sentenceArabic, translate, onSave, onClose }: ChunkCaptureProps) {
  const words = useMemo(() => lineWords(text), [text]);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [practising, setPractising] = useState<PracticePhrase | null>(null);

  const start = anchor === null ? null : Math.min(anchor, focus ?? anchor);
  const end = anchor === null ? null : Math.max(anchor, focus ?? anchor);
  const phrase = start === null || end === null ? null : chunkText(words, start, end);
  const isChunk = phrase !== null && end! > start!;

  const pick = (i: number) => {
    setSaved(null);
    if (anchor === null || focus !== null) {
      setAnchor(i);
      setFocus(null);
    } else {
      setFocus(i);
    }
  };

  const save = async () => {
    if (!phrase || !isChunk) return;
    setBusy(true);
    try {
      const arabic = (await translate(phrase)) ?? "";
      await onSave({ english: phrase, arabic, sentenceText: sentenceArabic, sentenceEnglish: text });
      setSaved(phrase);
    } finally {
      setBusy(false);
    }
  };

  const practise = async () => {
    if (!phrase || !isChunk) return;
    setBusy(true);
    try {
      // The meaning helps, and is no reason to stop when it does not come.
      const arabic = await translate(phrase).catch(() => null);
      setPractising({ english: phrase, arabic: arabic ?? undefined, line: text });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="group" aria-label="احفظ عبارة" className="mt-2 rounded-2xl bg-muted/50 p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">اختر أول كلمة في العبارة ثم آخر كلمة</p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="أغلق"
            className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      <div lang="en" dir="ltr" className="flex flex-wrap gap-1 font-english">
        {words.map((w, i) => {
          const inRun = start !== null && end !== null && i >= start && i <= end;
          return (
            <button
              key={`${i}-${w}`}
              type="button"
              aria-pressed={inRun}
              onClick={() => pick(i)}
              className={cn(
                "min-h-8 rounded-lg px-1.5 text-sm",
                inRun ? "bg-primary text-primary-foreground" : "bg-card text-foreground",
              )}
            >
              {w}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!isChunk || busy || saved === phrase}
          className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-3 text-sm text-primary-foreground disabled:opacity-40"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : saved === phrase && phrase ? (
            <Check className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <Plus className="h-3.5 w-3.5" aria-hidden />
          )}
          {saved === phrase && phrase ? "محفوظة" : "احفظ العبارة"}
        </button>
        <button
          type="button"
          onClick={() => void practise()}
          disabled={!isChunk || busy}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-foreground/60 px-3 text-sm text-foreground disabled:opacity-40"
        >
          <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden />
          تدرّب عليها
        </button>
        {phrase && (
          <span lang="en" dir="ltr" className="truncate font-english text-sm text-foreground">
            {phrase}
          </span>
        )}
      </div>
      {practising && <ChunkCoachSheet phrase={practising} onClose={() => setPractising(null)} />}
    </div>
  );
}

export default ChunkCapture;
