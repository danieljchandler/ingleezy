import type { DiscoverVideo } from "@/hooks/useDiscoverVideos";

/**
 * The moment a saved word or line came from: which clip, and which seconds.
 *
 * The four `moment_*` columns on `user_vocabulary` and `user_phrases` keep it,
 * so a card can link back to the second it was heard. Nothing is copied: the
 * link opens the clip at `?t=`.
 */
export interface MomentFields {
  moment_video_id?: string;
  moment_start_ms?: number;
  moment_end_ms?: number;
  moment_title?: string;
}

const isMs = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/**
 * The columns to write for a span of a clip, or none when the line has no
 * usable timing (the table refuses a span that ends before it starts).
 */
export function momentFields(
  video: Pick<DiscoverVideo, "id" | "title"> | null | undefined,
  startMs: unknown,
  endMs: unknown,
): MomentFields {
  if (!video?.id || !isMs(startMs) || !isMs(endMs)) return {};
  const start = Math.round(startMs);
  const end = Math.round(endMs);
  if (end <= start) return {};
  return {
    moment_video_id: video.id,
    moment_start_ms: start,
    moment_end_ms: end,
    moment_title: video.title,
  };
}

/** The link to a clip at a moment. Rounded up to a tenth, so it never lands in the line before. */
export function momentHref(videoId: string, startMs: number): string {
  return `/discover/${encodeURIComponent(videoId)}?t=${Math.max(0, Math.ceil(startMs / 100) / 10)}`;
}

/** A `?t=` value (seconds, whole or decimal) in milliseconds, or null for anything else. */
export function parseStartParam(value: string | null | undefined): number | null {
  const trimmed = value?.trim() ?? "";
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const ms = Math.round(Number(trimmed) * 1000);
  return Number.isFinite(ms) ? ms : null;
}

/** The line a start time opens on: the last one begun by then, the first when it is before them all, -1 for none. */
export function lineIndexAtMs(lines: ReadonlyArray<{ startMs?: number }>, atMs: number): number {
  if (lines.length === 0) return -1;
  let index = 0;
  lines.forEach((line, i) => {
    if (line.startMs !== undefined && line.startMs <= atMs) index = i;
  });
  return index;
}

/**
 * Whether a save failed only because the learner already has the word or line.
 * The save hooks turn the database's code into a message, so both are read.
 */
export function isAlreadySaved(err: unknown): boolean {
  return (
    (err as { code?: string } | null)?.code === "23505" ||
    (err instanceof Error && err.message.includes("موجودة بالفعل"))
  );
}
