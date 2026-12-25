import { useState } from "react";
import { Loader2, Music, Play, RefreshCw } from "lucide-react";
import { MoreAction } from "@/components/review/ReviewTools";
import { TappableArabicText } from "@/components/shared/TappableArabicText";
import { Button } from "@/components/ui/button";

interface JinglePanelProps {
  audioUrl: string | null | undefined;
  lyrics: string | null | undefined;
  loading: boolean;
  /** Plays the jingle, or makes the first one. */
  onPlay: () => void;
  onRegenerate: () => void;
  sentenceContext: { arabic?: string; english?: string };
}

/** The word's jingle: make it, play it, make another, read along. */
export const JinglePanel = ({ audioUrl, lyrics, loading, onPlay, onRegenerate, sentenceContext }: JinglePanelProps) => {
  const [showLyrics, setShowLyrics] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <MoreAction icon={loading ? Loader2 : audioUrl ? Play : Music} spin={loading} onClick={onPlay} disabled={loading}>
          {loading ? "جارٍ الإنشاء..." : audioUrl ? "شغّل الأنشودة" : "ولّد أنشودة"}
        </MoreAction>
        {audioUrl && !loading && (
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 bg-card"
            onClick={onRegenerate}
            aria-label="أعد توليد الأنشودة"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        )}
      </div>
      {audioUrl && lyrics && (
        <div className="rounded-2xl bg-card px-4 text-start">
          <button
            type="button"
            aria-expanded={showLyrics}
            onClick={() => setShowLyrics((was) => !was)}
            className="flex min-h-11 w-full items-center text-sm font-medium text-foreground"
          >
            {showLyrics ? "أخفِ الكلمات" : "كلمات الأنشودة"}
          </button>
          {showLyrics && (
            <div className="space-y-1 pb-4 font-arabic text-sm leading-relaxed" dir="auto">
              {lyrics.split(/\r?\n/).map((line, i) =>
                line.trim() ? (
                  <TappableArabicText key={i} text={line} source="jingle-lyrics" sentenceContext={sentenceContext} />
                ) : (
                  <div key={i} className="h-2" />
                ),
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
