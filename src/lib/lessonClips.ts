import type { TranscriptLine } from "@/types/transcript";
import { splitTranscriptLines } from "@/lib/onScreenText";
import { COMMON_ENGLISH, englishWords, momentSpan, sameWord, type ClipMoment, type ClipVideo } from "@/lib/wordClips";

/**
 * Real clips where somebody says what a lesson just taught.
 *
 * Read from the transcripts already published. A phrase counts when its words
 * come in a row; a single word counts in any regular form. Whole phrases come
 * first, being the stronger echo of the lesson, and one clip gives one moment.
 */
export interface LessonClip {
  /** The lesson's own wording. */
  taught: string;
  video: ClipVideo;
  moment: ClipMoment;
}

export const MAX_LESSON_CLIPS = 4;

/** "Can I have…?" is matched as "can i have"; nothing is matched on small words alone. */
function needle(taught: string): string[] | null {
  const words = englishWords(taught).map((w) => w.toLowerCase());
  if (words.length === 0) return null;
  if (words.length === 1) return COMMON_ENGLISH.has(words[0]) ? null : words;
  return words.length >= 3 || words.some((w) => !COMMON_ENGLISH.has(w)) ? words : null;
}

function findIn(line: string[], words: string[]): number {
  for (let i = 0; i + words.length <= line.length; i++) {
    const hit = words.length === 1 ? sameWord(line[i], words[0]) : words.every((w, k) => line[i + k] === w);
    if (hit) return i;
  }
  return -1;
}

export function pickLessonClips(videos: readonly ClipVideo[], taught: readonly string[], max = MAX_LESSON_CLIPS): LessonClip[] {
  const needles = taught
    .map((text) => ({ text, words: needle(text) }))
    .filter((n): n is { text: string; words: string[] } => n.words !== null)
    .sort((a, b) => b.words.length - a.words.length);

  const perVideo: Array<{ clip: LessonClip; rank: number }> = [];
  for (const video of videos) {
    let best: { clip: LessonClip; rank: number } | null = null;
    const lines = Array.isArray(video.transcript_lines) ? (video.transcript_lines as TranscriptLine[]) : [];
    for (const line of splitTranscriptLines(lines).spoken) {
      const english = line?.english?.trim();
      if (!english || typeof line.startMs !== "number" || typeof line.endMs !== "number") continue;
      const spoken = englishWords(english).map((w) => w.toLowerCase());
      for (const { text, words } of needles) {
        if (best && best.rank >= words.length) break;
        const at = findIn(spoken, words);
        if (at < 0) continue;
        const span = momentSpan(line.startMs, line.endMs, at, spoken.length);
        if (!span) break;
        best = {
          rank: words.length,
          clip: {
            taught: text,
            video,
            moment: {
              videoId: video.id,
              english,
              arabic: line.translation?.trim() ?? "",
              surface: spoken.slice(at, at + words.length).join(" "),
              ...span,
            },
          },
        };
        break;
      }
    }
    if (best) perVideo.push(best);
  }

  const used = new Set<string>();
  const out: LessonClip[] = [];
  // Different phrases before a second clip of the same one.
  for (const pass of [0, 1]) {
    for (const { clip } of [...perVideo].sort((a, b) => b.rank - a.rank)) {
      if (out.length === max) return out;
      if (out.includes(clip) || (pass === 0 && used.has(clip.taught))) continue;
      used.add(clip.taught);
      out.push(clip);
    }
  }
  return out;
}
