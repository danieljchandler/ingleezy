import { optionalColumns } from "@/lib/reviewOptionalColumns";

/**
 * The rating on a saved deck's write (My Words, My Phrases), for the
 * `review_log` triggers to copy.
 */
export const savedRatingColumns = optionalColumns("ingleezy:saved-rating-fields-missing-until", [
  "last_result",
  "last_result_at",
]);

/** The fields for a saved deck's rating write, stamped with its `last_reviewed_at`. */
export function savedRatingFields(
  rating: string | null | undefined,
  reviewedAt: string,
  nowMs: number = Date.now(),
): Record<string, unknown> {
  if (!savedRatingColumns.available(nowMs)) return {};
  return rating
    ? { last_result: rating, last_result_at: reviewedAt }
    : { last_result: null, last_result_at: null };
}

/** The fields an Undo writes with the snapshot it restores: the rating cleared. */
export function undoneRatingFields(nowMs: number = Date.now()): Record<string, unknown> {
  if (!savedRatingColumns.available(nowMs)) return {};
  return { last_result: null, last_result_at: null };
}
