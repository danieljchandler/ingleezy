/**
 * Fitting FSRS-6 weights to one learner's review history.
 *
 * Pure: no IO, no clock, deterministic. The hook (useFsrsFit) fetches
 * review_log and writes the result; this decides what the result is.
 */
import {
  FSRS6_DEFAULT_WEIGHTS,
  nextMemoryState,
  replayChangedByGuards,
  resolveWeights,
  retrievability,
  WEIGHT_COUNT,
  type MemoryState,
  type Rating,
} from "./spacedRepetition";

/**
 * The memory model a fit was chosen and scored under, stored with its weights
 * in profiles.fsrs_weights as { revision, weights }. A bare array is a fit
 * from before revisions were stored: revision 1. Revision 2 (2026-12-07) is
 * the replay with the invariant guards (spacedRepetition.replayChangedByGuards).
 */
export const FIT_MODEL_REVISION = 2;

export type StoredFit = { revision: number; weights: number[] };

/** What a new fit stores in profiles.fsrs_weights. */
export function storedFit(weights: readonly number[]): StoredFit {
  return { revision: FIT_MODEL_REVISION, weights: [...weights] };
}

/**
 * The weights a stored profiles.fsrs_weights value carries, or null when it
 * holds none the scheduler should use: not a fit at all, a vector
 * resolveWeights would reject, a revision this build does not know, or a
 * revision-1 fit whose replay the guards change, since the held-out score that
 * let it replace the stock weights was measured on a replay that no longer
 * runs. Such a learner schedules on the stock weights until they fit again.
 */
export function weightsFromStore(raw: unknown): number[] | null {
  let list: unknown;
  let revision: number;
  if (Array.isArray(raw)) {
    list = raw;
    revision = 1;
  } else if (raw !== null && typeof raw === "object" && Array.isArray((raw as StoredFit).weights)) {
    list = (raw as StoredFit).weights;
    revision = Number((raw as StoredFit).revision);
  } else {
    return null;
  }
  if (!(Number.isInteger(revision) && revision >= 1 && revision <= FIT_MODEL_REVISION)) return null;
  const candidate = (list as unknown[]).map((v) => (typeof v === "number" ? v : Number.NaN));
  if (resolveWeights(candidate) !== candidate) return null;
  if (revision < 2 && replayChangedByGuards(candidate)) return null;
  return candidate;
}

/** The columns of review_log a fit reads. */
export interface ReviewLogRow {
  deck: string;
  card_id: string;
  direction: string;
  rating: string | null;
  reviewed_at: string;
  elapsed_days?: number | string | null;
  repetitions_before?: number | string | null;
}

export interface HistoryReview {
  rating: Rating;
  /** Days since this card's previous review; 0 on the first. */
  elapsedDays: number;
  /** Epoch ms, for the time-based hold-out. */
  at: number;
}

export interface CardHistory {
  key: string;
  reviews: HistoryReview[];
}

/** Rated reviews below which no fit is attempted. */
export const MIN_REVIEWS_TO_FIT = 1000;
/** Most-recent share of the history held out to judge the fit. */
export const HOLD_OUT_FRACTION = 0.2;
/** Relative log-loss improvement on the held-out slice a fit must show. */
export const MIN_IMPROVEMENT = 0.005;

const RATINGS = new Set<string>(["again", "hard", "good", "easy"]);
const DAY_MS = 86_400_000;

/** Clip range per weight, after fsrs-rs clip_parameters. */
export const PARAMETER_BOUNDS: ReadonlyArray<readonly [number, number]> = Object.freeze([
  [0.001, 100], [0.001, 100], [0.001, 100], [0.001, 100],   // w0–w3 initial stability
  [1, 10], [0.001, 4],                                       // w4, w5 initial difficulty
  [0.001, 4], [0.001, 0.75],                                 // w6 delta, w7 mean reversion
  [0, 4.5], [0, 0.8], [0.001, 3.5],                          // w8–w10 recall stability
  [0.001, 5], [0.001, 0.25], [0.001, 0.9], [0, 4],           // w11–w14 forget stability
  [0, 1], [1, 6],                                            // w15 hard penalty, w16 easy bonus
  [0, 2], [0, 2], [0, 0.8],                                  // w17–w19 short-term
  [0.1, 0.8],                                                // w20 decay
]);

/** Whether a logged review was the card's first on that side. */
export function isFirstReview(row: ReviewLogRow): boolean {
  return row.elapsed_days == null && !(Number(row.repetitions_before) > 0);
}

/** Group a learner's log into per-card histories in review order. */
export function buildHistories(rows: ReviewLogRow[]): CardHistory[] {
  const byCard = new Map<string, Array<{ rating: Rating | null; at: number; first: boolean }>>();
  for (const row of rows) {
    const at = Date.parse(row.reviewed_at);
    if (!Number.isFinite(at)) continue;
    const key = `${row.deck}:${row.card_id}:${row.direction}`;
    let list = byCard.get(key);
    if (!list) { list = []; byCard.set(key, list); }
    const rating = row.rating && RATINGS.has(row.rating) ? (row.rating as Rating) : null;
    list.push({ rating, at, first: isFirstReview(row) });
  }
  const out: CardHistory[] = [];
  for (const [key, list] of byCard) {
    list.sort((a, b) => a.at - b.at);
    if (!list[0].first) continue;
    const reviews: HistoryReview[] = [];
    for (const [i, r] of list.entries()) {
      if (!r.rating) break;
      reviews.push({
        rating: r.rating,
        elapsedDays: i === 0 ? 0 : Math.max(0, (r.at - list[i - 1].at) / DAY_MS),
        at: r.at,
      });
    }
    if (reviews.length > 0) out.push({ key, reviews });
  }
  out.sort((a, b) => a.key.localeCompare(b.key));
  return out;
}

/** Rated reviews across all histories. */
export function countReviews(histories: CardHistory[]): number {
  return histories.reduce((n, h) => n + h.reviews.length, 0);
}

export interface LossOptions {
  /** Count only reviews at or after this epoch ms toward the loss. */
  after?: number;
  /** Count only reviews before this epoch ms. */
  before?: number;
}

/** Mean negative log-likelihood of the observed recalls under `w`. */
export function logLoss(histories: CardHistory[], w: readonly number[], options: LossOptions = {}): number {
  let sum = 0;
  let n = 0;
  const after = options.after ?? Number.NEGATIVE_INFINITY;
  const before = options.before ?? Number.POSITIVE_INFINITY;
  for (const history of histories) {
    let state: MemoryState | null = null;
    for (const review of history.reviews) {
      if (state && review.elapsedDays >= 1 && review.at >= after && review.at < before) {
        const r = Math.min(1 - 1e-6, Math.max(1e-6, retrievability(review.elapsedDays, state.stability, w)));
        const y = review.rating === "again" ? 0 : 1;
        sum += -(y * Math.log(r) + (1 - y) * Math.log(1 - r));
        n += 1;
      }
      state = nextMemoryState(w, state, review.rating, review.elapsedDays);
    }
  }
  return n === 0 ? Number.NaN : sum / n;
}

/** Epoch ms at which the most-recent `fraction` of scorable reviews begins. */
export function holdOutCutoff(histories: CardHistory[], fraction = HOLD_OUT_FRACTION): number {
  const times: number[] = [];
  for (const h of histories) {
    h.reviews.forEach((r, i) => { if (i > 0 && r.elapsedDays >= 1) times.push(r.at); });
  }
  if (times.length === 0) return Number.POSITIVE_INFINITY;
  times.sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(times.length - 1, Math.floor(times.length * (1 - fraction))));
  return times[idx];
}

export function clampWeights(w: readonly number[]): number[] {
  return w.map((v, i) => {
    const [lo, hi] = PARAMETER_BOUNDS[i];
    return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : (lo + hi) / 2));
  });
}

export interface FitOptions {
  start?: readonly number[];
  /** Passes over all 21 weights; each pass uses a smaller step. */
  stepFractions?: readonly number[];
  /** Only reviews before this epoch ms train. */
  before?: number;
}

/** Bounded coordinate descent on log loss. */
export function fitWeights(histories: CardHistory[], options: FitOptions = {}): { weights: number[]; loss: number } {
  const steps = options.stepFractions ?? [0.2, 0.08, 0.03, 0.01];
  const lossOf = (w: readonly number[]) => logLoss(histories, w, { before: options.before });
  let current = clampWeights(options.start ?? FSRS6_DEFAULT_WEIGHTS);
  let best = lossOf(current);
  if (!Number.isFinite(best)) return { weights: current, loss: best };

  for (const fraction of steps) {
    for (let i = 0; i < WEIGHT_COUNT; i++) {
      const [lo, hi] = PARAMETER_BOUNDS[i];
      const step = (hi - lo) * fraction;
      for (const delta of [step, -step]) {
        const candidate = [...current];
        candidate[i] = Math.min(hi, Math.max(lo, current[i] + delta));
        if (candidate[i] === current[i]) continue;
        const loss = lossOf(candidate);
        if (Number.isFinite(loss) && loss < best) {
          current = candidate;
          best = loss;
        }
      }
    }
  }
  return { weights: current, loss: best };
}

export type FitStatus = "too-few" | "kept-defaults" | "fitted";

export interface FitResult {
  status: FitStatus;
  reviews: number;
  stockLoss?: number;
  fittedLoss?: number;
  improvement?: number;
  weights?: number[];
}

/** Fit on older 80%, judge on newest 20%, adopt only if beating stock by MIN_IMPROVEMENT. */
export function fitFromLog(rows: ReviewLogRow[], options: { minReviews?: number } = {}): FitResult {
  const histories = buildHistories(rows);
  const reviews = countReviews(histories);
  if (reviews < (options.minReviews ?? MIN_REVIEWS_TO_FIT)) return { status: "too-few", reviews };

  const cutoff = holdOutCutoff(histories);
  const stockLoss = logLoss(histories, FSRS6_DEFAULT_WEIGHTS, { after: cutoff });
  if (!Number.isFinite(stockLoss)) return { status: "too-few", reviews };

  const { weights } = fitWeights(histories, { before: cutoff });
  const fittedLoss = logLoss(histories, weights, { after: cutoff });
  const improvement = Number.isFinite(fittedLoss) ? (stockLoss - fittedLoss) / stockLoss : Number.NEGATIVE_INFINITY;

  if (!(improvement >= MIN_IMPROVEMENT)) {
    return { status: "kept-defaults", reviews, stockLoss, fittedLoss, improvement };
  }
  return { status: "fitted", reviews, stockLoss, fittedLoss, improvement, weights };
}
