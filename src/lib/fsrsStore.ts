/**
 * How a learner's fitted FSRS weights are stored in profiles.fsrs_weights and
 * read back. Apart from fsrsFit so the pages that only schedule with a fit
 * (Review and the rest) do not load the fitter.
 */
import { replayChangedByGuards, resolveWeights } from "./spacedRepetition";

/**
 * The memory model a fit was chosen and scored under, stored with its weights
 * as { revision, weights }. A bare array is a fit from before revisions were
 * stored: revision 1. Revision 2 (2026-12-07) is the replay with the
 * invariant guards.
 */
export const FIT_MODEL_REVISION = 2;

export type StoredFit = { revision: number; weights: number[] };

/**
 * For each revision below FIT_MODEL_REVISION, which weight sets the next
 * revision replays differently. A fit is scored on its replay, so a fit whose
 * replay changed after it was stored has a score that no longer stands.
 * Bumping FIT_MODEL_REVISION means adding the entry for the revision it
 * retires (fsrsStore.test.ts fails until there is one); a revision with no
 * entry drops every fit stored under it.
 */
export const REPLAY_CHANGED_AFTER: Readonly<Record<number, (w: readonly number[]) => boolean>> = Object.freeze({
  1: replayChangedByGuards,
});

/** What a new fit stores in profiles.fsrs_weights. */
export function storedFit(weights: readonly number[]): StoredFit {
  return { revision: FIT_MODEL_REVISION, weights: [...weights] };
}

/**
 * The weights a stored profiles.fsrs_weights value carries, or null when it
 * holds none the scheduler should use: not a fit at all, a vector
 * resolveWeights would not use as given, a revision this build does not know,
 * or a fit whose replay a later revision changed. Such a learner schedules on
 * the stock weights until they fit again.
 */
export function weightsFromStore(raw: unknown): number[] | null {
  let list: unknown[];
  let revision: unknown;
  if (Array.isArray(raw)) {
    list = raw;
    revision = 1;
  } else if (raw !== null && typeof raw === "object" && Array.isArray((raw as StoredFit).weights)) {
    list = (raw as StoredFit).weights;
    revision = (raw as StoredFit).revision;
  } else {
    return null;
  }
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 1 || revision > FIT_MODEL_REVISION) {
    return null;
  }
  const candidate = list.map((v) => (typeof v === "number" ? v : Number.NaN));
  if (resolveWeights(candidate) !== candidate) return null;
  for (let r = revision; r < FIT_MODEL_REVISION; r++) {
    const changed = REPLAY_CHANGED_AFTER[r];
    if (!changed || changed(candidate)) return null;
  }
  return candidate;
}
