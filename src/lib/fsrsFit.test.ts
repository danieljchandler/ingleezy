import { describe, expect, it } from "vitest";
import {
  buildHistories,
  clampWeights,
  countReviews,
  fitFromLog,
  fitWeights,
  holdOutCutoff,
  isFirstReview,
  logLoss,
  MIN_IMPROVEMENT,
  MIN_REVIEWS_TO_FIT,
  PARAMETER_BOUNDS,
  type CardHistory,
  type ReviewLogRow,
} from "./fsrsFit";
import { FSRS6_DEFAULT_WEIGHTS, nextMemoryState, retrievability, WEIGHT_COUNT, type Rating } from "./spacedRepetition";

const DAY = 86_400_000;
const T0 = Date.parse("2026-01-01T00:00:00Z");

function prng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 0x1_0000_0000; };
}

function simulate(truth: readonly number[], cards: number, reviewsPerCard: number, seed: number): ReviewLogRow[] {
  const rand = prng(seed);
  const rows: ReviewLogRow[] = [];
  for (let c = 0; c < cards; c++) {
    let state = null as ReturnType<typeof nextMemoryState> | null;
    let at = T0 + Math.floor(rand() * 30) * DAY;
    let elapsed = 0;
    for (let i = 0; i < reviewsPerCard; i++) {
      let rating: Rating;
      if (!state) rating = rand() < 0.15 ? "again" : rand() < 0.5 ? "good" : "easy";
      else {
        const r = retrievability(elapsed, state.stability, truth);
        rating = rand() < r ? (rand() < 0.2 ? "hard" : rand() < 0.8 ? "good" : "easy") : "again";
      }
      rows.push({ deck: "word", card_id: `c${c}`, direction: "recognition", rating, reviewed_at: new Date(at).toISOString() });
      state = nextMemoryState(truth, state, rating, elapsed);
      elapsed = Math.max(1, Math.round(state.stability * (0.6 + rand() * 0.8)));
      at += elapsed * DAY;
    }
  }
  return rows;
}

describe("buildHistories", () => {
  it("groups by deck, card and direction, in time order, with elapsed days", () => {
    const rows: ReviewLogRow[] = [
      { deck: "word", card_id: "a", direction: "recognition", rating: "good", reviewed_at: "2026-01-05T00:00:00Z" },
      { deck: "word", card_id: "a", direction: "recognition", rating: "again", reviewed_at: "2026-01-01T00:00:00Z" },
      { deck: "word", card_id: "a", direction: "production", rating: "good", reviewed_at: "2026-01-02T00:00:00Z" },
    ];
    const h = buildHistories(rows);
    expect(h.map((x) => x.key)).toEqual(["word:a:production", "word:a:recognition"]);
    const rec = h[1];
    expect(rec.reviews.map((r) => r.rating)).toEqual(["again", "good"]);
    expect(rec.reviews[0].elapsedDays).toBe(0);
    expect(rec.reviews[1].elapsedDays).toBeCloseTo(4);
    expect(countReviews(h)).toBe(3);
  });

  it("stops a history at a review logged with no rating, rather than measure across it", () => {
    const rows: ReviewLogRow[] = [
      { deck: "word", card_id: "a", direction: "recognition", rating: "again", reviewed_at: "2026-01-01T00:00:00Z" },
      { deck: "word", card_id: "a", direction: "recognition", rating: null, reviewed_at: "2026-01-03T00:00:00Z", elapsed_days: 2 },
      { deck: "word", card_id: "a", direction: "recognition", rating: "good", reviewed_at: "2026-01-05T00:00:00Z", elapsed_days: 2 },
    ];
    expect(buildHistories(rows).map((x) => x.reviews.map((r) => r.rating))).toEqual([["again"]]);
  });

  it("leaves out a card whose log starts after its first review", () => {
    const later = { deck: "saved_word", direction: "recognition", rating: "good" } as const;
    const rows: ReviewLogRow[] = [
      { ...later, card_id: "old", reviewed_at: "2026-01-05T00:00:00Z", elapsed_days: 12, repetitions_before: 3 },
      { ...later, card_id: "old", reviewed_at: "2026-01-20T00:00:00Z", elapsed_days: 15, repetitions_before: 4 },
      { ...later, card_id: "anki", reviewed_at: "2026-01-06T00:00:00Z", elapsed_days: null, repetitions_before: 7 },
      { ...later, card_id: "new", reviewed_at: "2026-01-07T00:00:00Z", elapsed_days: null, repetitions_before: 0 },
      { ...later, card_id: "new", reviewed_at: "2026-01-10T00:00:00Z", elapsed_days: 3, repetitions_before: 1 },
      { ...later, deck: "word", card_id: "w", reviewed_at: "2026-01-08T00:00:00Z", elapsed_days: null, repetitions_before: null },
    ];
    expect(buildHistories(rows).map((x) => x.key)).toEqual(["saved_word:new:recognition", "word:w:recognition"]);
  });

  it("reads the log's numbers as PostgREST sends them", () => {
    const row: ReviewLogRow = {
      deck: "word", card_id: "a", direction: "recognition", rating: "good",
      reviewed_at: "2026-01-01T00:00:00Z", elapsed_days: "3.5", repetitions_before: "2",
    };
    expect(isFirstReview(row)).toBe(false);
    expect(isFirstReview({ ...row, elapsed_days: null, repetitions_before: "0" })).toBe(true);
  });
});

describe("logLoss", () => {
  const histories: CardHistory[] = [{
    key: "k",
    reviews: [
      { rating: "good", elapsedDays: 0, at: T0 },
      { rating: "good", elapsedDays: 0.01, at: T0 + 1000 },
      { rating: "good", elapsedDays: 3, at: T0 + 3 * DAY },
      { rating: "again", elapsedDays: 30, at: T0 + 33 * DAY },
    ],
  }];

  it("scores only reviews after the first and not on the same day", () => {
    const loss = logLoss(histories, FSRS6_DEFAULT_WEIGHTS);
    expect(Number.isFinite(loss)).toBe(true);
    const onlyLate = logLoss(histories, FSRS6_DEFAULT_WEIGHTS, { after: T0 + 10 * DAY });
    expect(onlyLate).toBeGreaterThan(loss);
  });

  it("is NaN when nothing is scorable", () => {
    expect(Number.isNaN(logLoss([{ key: "x", reviews: [{ rating: "good", elapsedDays: 0, at: T0 }] }], FSRS6_DEFAULT_WEIGHTS))).toBe(true);
  });
});

describe("holdOutCutoff and clampWeights", () => {
  it("puts the newest fifth of scorable reviews after the cutoff", () => {
    const rows = simulate(FSRS6_DEFAULT_WEIGHTS, 40, 6, 3);
    const h = buildHistories(rows);
    const cutoff = holdOutCutoff(h, 0.2);
    let before = 0, after = 0;
    for (const x of h) {
      x.reviews.forEach((r, i) => {
        if (i > 0 && r.elapsedDays >= 1) {
          if (r.at >= cutoff) after++;
          else before++;
        }
      });
    }
    expect(after / (before + after)).toBeGreaterThan(0.12);
    expect(after / (before + after)).toBeLessThan(0.3);
  });

  it("keeps every weight inside its bound and repairs a non-finite one", () => {
    expect(PARAMETER_BOUNDS).toHaveLength(WEIGHT_COUNT);
    const wild = FSRS6_DEFAULT_WEIGHTS.map(() => 1e9);
    wild[3] = Number.NaN;
    const c = clampWeights(wild);
    c.forEach((v, i) => { expect(v).toBeLessThanOrEqual(PARAMETER_BOUNDS[i][1]); expect(v).toBeGreaterThanOrEqual(PARAMETER_BOUNDS[i][0]); });
    expect(Number.isFinite(c[3])).toBe(true);
  });
});

describe("fitting", () => {
  it("lowers training loss and stays within bounds", () => {
    const stronger = [...FSRS6_DEFAULT_WEIGHTS]; stronger[8] += 0.7;
    const h = buildHistories(simulate(stronger, 120, 7, 11));
    const stock = logLoss(h, FSRS6_DEFAULT_WEIGHTS);
    const { weights, loss } = fitWeights(h, { stepFractions: [0.2, 0.08] });
    expect(loss).toBeLessThan(stock);
    weights.forEach((v, i) => { expect(v).toBeLessThanOrEqual(PARAMETER_BOUNDS[i][1]); expect(v).toBeGreaterThanOrEqual(PARAMETER_BOUNDS[i][0]); });
  });

  it("adopts a fit for a learner whose memory genuinely differs from the defaults", () => {
    const stronger = [...FSRS6_DEFAULT_WEIGHTS]; stronger[8] += 0.7; stronger[20] = 0.35;
    const result = fitFromLog(simulate(stronger, 200, 7, 5));
    expect(result.status).toBe("fitted");
    expect(result.improvement!).toBeGreaterThanOrEqual(MIN_IMPROVEMENT);
    expect(result.fittedLoss!).toBeLessThan(result.stockLoss!);
    expect(result.weights).toHaveLength(WEIGHT_COUNT);
  });

  it("refuses to fit on too little history", () => {
    const result = fitFromLog(simulate(FSRS6_DEFAULT_WEIGHTS, 20, 5, 1));
    expect(result.status).toBe("too-few");
    expect(result.reviews).toBeLessThan(MIN_REVIEWS_TO_FIT);
    expect(result.weights).toBeUndefined();
  });

  it("keeps the defaults when the fit does not beat them on the held-out slice", () => {
    const result = fitFromLog(simulate(FSRS6_DEFAULT_WEIGHTS, 60, 6, 9), { minReviews: 100 });
    expect(["kept-defaults", "fitted"]).toContain(result.status);
    if (result.status === "kept-defaults") expect(result.weights).toBeUndefined();
    else expect(result.improvement!).toBeGreaterThanOrEqual(MIN_IMPROVEMENT);
  });
});
