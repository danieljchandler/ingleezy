// What a clip shows on screen, for display — separate from what it says.
//
// Ported from Hikaya (src/lib/onScreenText.ts), direction flipped: here the
// overlay is usually English (what the learner is learning) and its
// explanation is the learner's Arabic. Bridged Arabic clips keep working the
// other way round, because the text and its support come from `lineView`.
//
// Overlays reach the page two ways. The current pipeline tags them in
// `transcript_lines` (`source: "on_screen"` or `segmentType: "text_overlay"`),
// which is exactly what made a caption read as a line of speech. A
// `visual_timeline` column, as Hikaya has, is read first when a row carries
// one, so the component does not need to know which it got.
import type { TranscriptLine } from "@/types/transcript";
import { lineView } from "@/lib/watch";

/** One overlay, ready to render. */
export type ScreenTextLine = {
  id: string;
  /** The text as it appears on the video. */
  text: string;
  /** Which language `text` is in: decides direction and font. */
  lang: "en" | "ar";
  /** The explanation, in the other language. */
  translation?: string;
  startSeconds?: number;
  endSeconds?: number;
  confidence?: "high" | "medium" | "low";
};

/** True for a transcript row that is text on screen, not speech. */
export function isOnScreenLine(line: unknown): boolean {
  if (!line || typeof line !== "object") return false;
  const row = line as Record<string, unknown>;
  return row.source === "on_screen" || row.segmentType === "text_overlay";
}

/**
 * Split a stored transcript into what was said and what was merely shown.
 *
 * Line-by-line playback, shadowing and word saving all want the spoken half
 * only: an overlay has no audio at its timestamp to play.
 */
export function splitTranscriptLines<T>(lines: T[] | null | undefined): {
  spoken: T[];
  onScreen: T[];
} {
  if (!Array.isArray(lines)) return { spoken: [], onScreen: [] };
  const spoken: T[] = [];
  const onScreen: T[] = [];
  for (const line of lines) (isOnScreenLine(line) ? onScreen : spoken).push(line);
  return { spoken, onScreen };
}

const hasArabicScript = (s: string) => /[؀-ۿ]/.test(s);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

function fromTimeline(timeline: unknown): ScreenTextLine[] {
  if (!Array.isArray(timeline)) return [];
  const out: ScreenTextLine[] = [];
  timeline.forEach((moment, index) => {
    if (!moment || typeof moment !== "object") return;
    const row = moment as Record<string, unknown>;
    const text = str(row.text);
    if (!text) return;
    const confidence = row.confidence;
    out.push({
      id: `screen-${index}-${num(row.startSeconds) ?? index}`,
      text,
      lang: hasArabicScript(text) ? "ar" : "en",
      translation: str(row.translation),
      startSeconds: num(row.startSeconds),
      endSeconds: num(row.endSeconds),
      confidence:
        confidence === "high" || confidence === "medium" || confidence === "low" ? confidence : undefined,
    });
  });
  return out;
}

function fromTranscript(lines: unknown): ScreenTextLine[] {
  if (!Array.isArray(lines)) return [];
  return lines
    .filter(isOnScreenLine)
    .map((line, index) => {
      const row = line as TranscriptLine;
      const view = lineView(row);
      const startMs = num(row.startMs);
      const endMs = num(row.endMs);
      return {
        id: typeof row.id === "string" ? row.id : `legacy-screen-${index}`,
        text: view.spoken,
        lang: view.spokenLang,
        translation: view.support || undefined,
        startSeconds: startMs === undefined ? undefined : startMs / 1000,
        endSeconds: endMs === undefined ? undefined : endMs / 1000,
        confidence: row.needs_review ? ("low" as const) : undefined,
      };
    })
    .filter((line) => line.text.length > 0);
}

/**
 * Every overlay this clip has. The transcript is only consulted when the
 * timeline is empty: reading both would show the same caption twice.
 */
export function screenTextFor(
  video: { visual_timeline?: unknown; transcript_lines?: unknown } | null | undefined,
): ScreenTextLine[] {
  if (!video) return [];
  const timeline = fromTimeline(video.visual_timeline);
  if (timeline.length > 0) return timeline;
  return fromTranscript(video.transcript_lines);
}
