import { MonitorPlay, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TranscriptLine } from "@/types/transcript";

interface OnScreenTextEditorProps {
  /** The clip's on-screen lines only (see splitTranscriptLines). */
  lines: TranscriptLine[];
  onChange: (lines: TranscriptLine[]) => void;
  /**
   * Whether the clip is native English. Decides where a line's text lives:
   * `english` (with its Arabic explanation in `arabic`) or `arabic` (with its
   * English in `translation`), the same split `lineView` reads.
   */
  englishClip: boolean;
  culturalContext: string;
  onCulturalContextChange: (value: string) => void;
}

const isEnglishLine = (line: TranscriptLine) => typeof line.english === "string";

/** A new, empty on-screen line for this kind of clip. */
export function newOnScreenLine(englishClip: boolean): TranscriptLine {
  return {
    id: crypto.randomUUID().slice(0, 8),
    ...(englishClip ? { english: "" } : {}),
    arabic: "",
    translation: "",
    tokens: [],
    source: "on_screen",
    segmentType: "text_overlay",
  };
}

/**
 * The text written on the video (a meme's caption) and the note that explains
 * it, edited apart from the spoken transcript.
 *
 * Learners see these two together above the dialogue: the caption, then the
 * cultural context underneath. A clip can have both captions and speech, or
 * only captions, so this card stands on its own and shows even while the
 * transcript is still being made.
 */
export function OnScreenTextEditor({
  lines,
  onChange,
  englishClip,
  culturalContext,
  onCulturalContextChange,
}: OnScreenTextEditorProps) {
  const update = (index: number, patch: Partial<TranscriptLine>) =>
    onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <MonitorPlay className="h-4 w-4 text-muted-foreground" aria-hidden />
          <Label>On-screen text (meme text)</Label>
        </div>
        <p className="text-xs text-muted-foreground">
          Text shown in the video, not spoken. Learners see it in its own box above the dialogue.
          To move a line out of the transcript, use its screen button in the transcript below.
        </p>

        {lines.length === 0 && (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            No on-screen text yet.
          </p>
        )}

        <ul className="space-y-2">
          {lines.map((line, i) => {
            const english = isEnglishLine(line);
            const text = english ? line.english ?? "" : line.arabic;
            const explanation = english ? line.arabic : line.translation;
            return (
              <li key={line.id} className="flex items-start gap-2 rounded-lg bg-muted/40 p-2">
                <div className="flex-1 space-y-1.5">
                  <Input
                    aria-label={`On-screen text ${i + 1}`}
                    value={text}
                    dir="auto"
                    placeholder="Text as it appears on screen"
                    onChange={(e) =>
                      update(i, english ? { english: e.target.value } : { arabic: e.target.value })
                    }
                  />
                  <Input
                    aria-label={`On-screen text ${i + 1} explanation`}
                    value={explanation ?? ""}
                    dir="auto"
                    placeholder={english ? "Arabic meaning for the learner" : "English meaning"}
                    onChange={(e) =>
                      update(i, english ? { arabic: e.target.value } : { translation: e.target.value })
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete on-screen text ${i + 1}`}
                  title="Delete"
                  className="text-destructive hover:text-destructive"
                  onClick={() => onChange(lines.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...lines, newOnScreenLine(englishClip)])}
        >
          <Plus className="h-3 w-3 me-2" />
          Add on-screen text
        </Button>
      </div>

      <div className="space-y-2">
        <Label htmlFor="cultural-context">Cultural context</Label>
        <p className="text-xs text-muted-foreground">
          Explains the meme or the culture behind the clip. Shown to learners right under the on-screen text.
        </p>
        <Textarea
          id="cultural-context"
          value={culturalContext}
          onChange={(e) => onCulturalContextChange(e.target.value)}
          placeholder="What the joke is, why it's funny, what a learner needs to know..."
          rows={4}
          dir="auto"
        />
      </div>
    </div>
  );
}

export default OnScreenTextEditor;
