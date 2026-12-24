/**
 * Following an episode's script while its full recording plays.
 *
 * `line_durations` holds how many seconds each line runs in the one stitched
 * file, so line `i` starts at the sum of the durations before it. They are
 * summed as they are: rounding each would drift by whole lines on a long one.
 */

const usable = (d: unknown): number => (typeof d === "number" && Number.isFinite(d) && d > 0 ? d : 0);

/** When each line starts, in seconds. A bad duration counts as zero rather than spoiling every later start. */
export function lineStartTimes(durations: readonly number[] | null | undefined, lineCount: number): number[] {
  if (!Array.isArray(durations)) return [];
  const starts: number[] = [];
  let at = 0;
  for (const d of durations.slice(0, lineCount)) {
    starts.push(at);
    at += usable(d);
  }
  return starts;
}

/** The line sounding at `seconds`: the last one that has started. Null when nothing is timed. */
export function lineIndexAt(starts: readonly number[], seconds: number): number | null {
  if (starts.length === 0 || !Number.isFinite(seconds)) return null;
  let index = 0;
  while (index + 1 < starts.length && starts[index + 1] <= seconds) index++;
  return index;
}

/** `m:ss`. Anything unusable reads as 0:00. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
