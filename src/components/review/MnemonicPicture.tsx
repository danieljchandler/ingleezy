import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LearnerToolError, callLearnerTool } from "@/lib/learnerTools";

export type MnemonicDeck = "user_vocabulary" | "user_phrases" | "word_reviews";

interface MnemonicPictureProps {
  deck: MnemonicDeck;
  /** The row's id, or the word's id for `word_reviews`. */
  id: string;
  english: string;
  /** The picture already kept for this card. */
  imageUrl: string | null;
  /** Told about a new picture. The server has already kept it on the row. */
  onMade: (imageUrl: string) => void;
}

/**
 * A picture that ties the word to its meaning, drawn on request.
 *
 * The learner can say what to draw, and can ask again: a first attempt that
 * does not say the word to them is worse than no picture.
 */
export function MnemonicPicture({ deck, id, english, imageUrl, onMade }: MnemonicPictureProps) {
  const [idea, setIdea] = useState("");
  const [drawn, setDrawn] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The picture can land after the learner has moved on to another card.
  const current = useRef(id);
  current.current = id;

  useEffect(() => {
    setIdea("");
    setDrawn(null);
    setError(null);
    setLoading(false);
  }, [deck, id]);

  const draw = async () => {
    setLoading(true);
    setError(null);
    try {
      const wanted = idea.trim();
      const made = await callLearnerTool<{ image_url?: string; idea?: string }>("mnemonic_image", {
        deck,
        id,
        ...(wanted ? { idea: wanted } : {}),
      });
      if (!made?.image_url) throw new LearnerToolError("tool_failed", "تعذّر رسم الصورة. حاول مرة أخرى.");
      onMade(made.image_url);
      if (current.current === id) setDrawn(made.idea ?? null);
    } catch (err) {
      if (current.current === id) {
        setError(err instanceof LearnerToolError ? err.message : "تعذّر رسم الصورة. حاول مرة أخرى.");
      }
    } finally {
      if (current.current === id) setLoading(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl bg-card p-4 text-start">
      <p className="text-sm font-semibold text-foreground">صورة تساعدك على التذكّر</p>
      {imageUrl && (
        <img
          src={imageUrl}
          alt={`صورة لتذكّر ${english}`}
          className="max-h-56 w-full rounded-xl bg-muted object-contain"
        />
      )}
      {drawn && (
        <p dir="auto" data-no-translate className="text-sm leading-6 text-muted-foreground">
          {drawn}
        </p>
      )}
      <Input
        value={idea}
        onChange={(event) => setIdea(event.target.value)}
        maxLength={200}
        disabled={loading}
        aria-label="فكرتك للصورة"
        placeholder="فكرتك للصورة (اختياري)"
        className="h-11"
      />
      <Button variant={imageUrl ? "outline" : "default"} onClick={draw} disabled={loading} className="h-11 w-full gap-2">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : imageUrl ? (
          <RefreshCw className="h-4 w-4" aria-hidden />
        ) : (
          <ImagePlus className="h-4 w-4" aria-hidden />
        )}
        {loading ? "جارٍ الرسم..." : imageUrl ? "ارسمها من جديد" : "ارسم الصورة"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
