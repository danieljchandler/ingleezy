import { Loader2, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { scoreBand } from "@/hooks/useAzurePronunciation";
import { cn } from "@/lib/utils";

interface QuizTakeResultProps {
  score: number;
  recognizedText: string | null;
  target: string;
  transliteration?: string | null;
  targetAudio: { url: string | null; loading: boolean; play: (url: string) => void };
  onRetry: () => void;
  ask: { arabic: string; english?: string };
}

/**
 * Displays the English speech recognition attempt alongside the target English word/sentence.
 */
export const QuizTakeResult = ({
  score,
  recognizedText,
  target,
  transliteration,
  targetAudio,
  onRetry,
  ask,
}: QuizTakeResultProps) => {
  const band = scoreBand(Math.round(score));
  const recognized = recognizedText?.trim() || null;

  return (
    <div className="w-full max-w-xs mx-auto rounded-xl bg-muted/40 border border-border p-4 animate-in fade-in duration-300">
      <div className="mb-1">
        <span className={cn("text-3xl font-bold", band.color)}>{Math.round(score)}</span>
        <span className="text-sm text-muted-foreground ms-1">/ 100</span>
      </div>
      <p className={cn("text-sm font-medium mb-3", band.color)}>{band.label}</p>

      <p className="text-[10px] font-semibold tracking-wide text-muted-foreground">ما سمعناه</p>
      <p dir="ltr" className="font-english text-lg mb-3 text-foreground">
        {recognized ?? "...لم نتمكّن من تمييز الكلام"}
      </p>

      <p className="text-[10px] font-semibold tracking-wide text-muted-foreground">الإجابة المطلوبة</p>
      <div className="flex items-center justify-center gap-2">
        <p dir="ltr" className="font-english text-2xl font-bold text-foreground">
          {target}
        </p>
        <button
          type="button"
          onClick={() => targetAudio.url && targetAudio.play(targetAudio.url)}
          disabled={!targetAudio.url}
          aria-label="استمع إلى النطق الصحيح"
          className="p-2 rounded-full bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-40"
        >
          {targetAudio.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
      {transliteration && <p className="text-sm text-muted-foreground italic mt-1">{transliteration}</p>}

      <div className="mt-3 flex justify-center gap-2 flex-wrap">
        <Button variant="ghost" size="sm" onClick={onRetry} className="gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" />
          أعد المحاولة
        </Button>
        <AskAISentence arabic={ask.arabic} english={ask.english} variant="chip" />
      </div>
    </div>
  );
};
