import { describe, expect, it } from "vitest";
import {
  buildHistories,
  FIT_MODEL_REVISION,
  storedFit,
  weightsFromStore,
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

// ── Mutation survivors (must-not-break step 4) ───────────────────────────────
describe("mutation survivors: fsrsFit", () => {
  const W = FSRS6_DEFAULT_WEIGHTS;
  const row = (over: Partial<ReviewLogRow>): ReviewLogRow => ({
    deck: "word", card_id: "a", direction: "recognition", rating: "good", reviewed_at: "2026-01-01T00:00:00Z", ...over,
  });

  describe("isFirstReview", () => {
    it("is false once a review was logged before it, whatever the repetitions say", () => {
      expect(isFirstReview(row({ elapsed_days: 5, repetitions_before: 0 }))).toBe(false);
      expect(isFirstReview(row({ elapsed_days: 5 }))).toBe(false);
      expect(isFirstReview(row({ elapsed_days: 0, repetitions_before: 0 }))).toBe(false);
    });
    it("is true with neither a previous review nor carried-in repetitions", () => {
      expect(isFirstReview(row({}))).toBe(true);
      expect(isFirstReview(row({ elapsed_days: null, repetitions_before: 0 }))).toBe(true);
      expect(isFirstReview(row({ elapsed_days: null, repetitions_before: 2 }))).toBe(false);
    });
  });

  describe("buildHistories on rows it cannot use", () => {
    it("drops a row whose timestamp does not parse", () => {
      const h = buildHistories([
        row({ reviewed_at: "2026-01-01T00:00:00Z" }),
        row({ reviewed_at: "not a date", rating: "again" }),
        row({ reviewed_at: "2026-01-04T00:00:00Z", elapsed_days: 3 }),
      ]);
      expect(h).toHaveLength(1);
      expect(h[0].reviews.map((r) => r.rating)).toEqual(["good", "good"]);
      expect(h[0].reviews.every((r) => Number.isFinite(r.at))).toBe(true);
      expect(buildHistories([row({ reviewed_at: "garbage" })])).toEqual([]);
    });

    it("treats a rating that is not one of the four as unrated, and stops there", () => {
      const rows = [
        row({ reviewed_at: "2026-01-01T00:00:00Z", rating: "good" }),
        row({ reviewed_at: "2026-01-03T00:00:00Z", rating: "bogus", elapsed_days: 2 }),
        row({ reviewed_at: "2026-01-05T00:00:00Z", rating: "good", elapsed_days: 2 }),
      ];
      expect(buildHistories(rows)[0].reviews.map((r) => r.rating)).toEqual(["good"]);
      rows[1].rating = "";
      expect(buildHistories(rows)[0].reviews).toHaveLength(1);
    });

    it("has no history for a card whose first review is unrated", () => {
      expect(buildHistories([row({ rating: null })])).toEqual([]);
      expect(buildHistories([row({ rating: "bogus" }), row({ reviewed_at: "2026-01-03T00:00:00Z", elapsed_days: 2 })])).toEqual([]);
    });
  });

  describe("logLoss, term by term", () => {
    // [good e0] [good, same day] [good after 3d] [again after 30d]
    const t = (days: number) => T0 + days * DAY;
    const hist: CardHistory[] = [{
      key: "k",
      reviews: [
        { rating: "good", elapsedDays: 0, at: t(0) },
        { rating: "good", elapsedDays: 0.5, at: t(0.5) },
        { rating: "good", elapsedDays: 3, at: t(3.5) },
        { rating: "again", elapsedDays: 30, at: t(33.5) },
      ],
    }];
    const s0 = nextMemoryState(W, null, "good", 0);
    const s1 = nextMemoryState(W, s0, "good", 0.5);
    const s2 = nextMemoryState(W, s1, "good", 3);
    const recalled = -Math.log(retrievability(3, s1.stability, W));          // the 3-day Good
    const lapsed = -Math.log(1 - retrievability(30, s2.stability, W));       // the 30-day Again
    const at2 = t(3.5), at3 = t(33.5);

    it("averages the two scorable reviews and skips the same-day one", () => {
      expect(logLoss(hist, W)).toBeCloseTo((recalled + lapsed) / 2, 12);
    });

    it("scores a lapse by -ln(1-R) and a recall by -ln(R)", () => {
      expect(logLoss(hist, W, { after: at3 })).toBeCloseTo(lapsed, 12);
      expect(logLoss(hist, W, { before: at3 })).toBeCloseTo(recalled, 12);
    });

    it("counts a review at `after` and not one at `before`", () => {
      expect(logLoss(hist, W, { after: at2 })).toBeCloseTo((recalled + lapsed) / 2, 12);
      expect(logLoss(hist, W, { after: at2 + 1 })).toBeCloseTo(lapsed, 12);
      expect(logLoss(hist, W, { before: at3 + 1 })).toBeCloseTo((recalled + lapsed) / 2, 12);
      expect(logLoss(hist, W, { after: at2, before: at3 })).toBeCloseTo(recalled, 12);
    });

    it("scores a gap of exactly one day and not one just under it", () => {
      const gap = (e: number): CardHistory[] => [{ key: "g", reviews: [
        { rating: "good", elapsedDays: 0, at: T0 }, { rating: "good", elapsedDays: e, at: T0 + e * DAY },
      ] }];
      expect(logLoss(gap(1), W)).toBeCloseTo(-Math.log(retrievability(1, s0.stability, W)), 12);
      expect(Number.isNaN(logLoss(gap(0.999), W))).toBe(true);
    });

    it("never scores a history's first review, whatever its gap says", () => {
      const lone: CardHistory[] = [{ key: "l", reviews: [{ rating: "good", elapsedDays: 5, at: T0 }] }];
      expect(Number.isNaN(logLoss(lone, W))).toBe(true);
    });
  });

  describe("holdOutCutoff, exactly", () => {
    const d = (days: number) => T0 + days * DAY;
    // Scorable (not first, gap >= 1) at days 3..12; noise that must not count:
    // a first review with a long gap, same-day re-reviews, and a gap of exactly 1.
    const histories: CardHistory[] = [
      { key: "A", reviews: [
        { rating: "good", elapsedDays: 4, at: d(0.5) },      // first: never scorable
        { rating: "good", elapsedDays: 3, at: d(3) },
        { rating: "good", elapsedDays: 0.5, at: d(0.2) },    // same day
        { rating: "good", elapsedDays: 1, at: d(6) },        // exactly one day: scorable
        { rating: "good", elapsedDays: 2, at: d(8) },
        { rating: "good", elapsedDays: 2, at: d(10) },
        { rating: "good", elapsedDays: 2, at: d(12) },
      ] },
      { key: "B", reviews: [
        { rating: "good", elapsedDays: 0, at: d(1) },
        { rating: "good", elapsedDays: 2, at: d(4) },
        { rating: "good", elapsedDays: 2, at: d(5) },
        { rating: "good", elapsedDays: 2, at: d(7) },
        { rating: "good", elapsedDays: 2, at: d(9) },
        { rating: "good", elapsedDays: 2, at: d(11) },
      ] },
    ];
    it("starts the newest share at the right scorable review", () => {
      // Ten scorable times, days 3..12; the newest quarter starts at index 7.
      expect(holdOutCutoff(histories, 0.25)).toBe(d(10));
      expect(holdOutCutoff(histories, 0.5)).toBe(d(8));
      expect(holdOutCutoff(histories, 0.1)).toBe(d(12));
    });
    it("counts a gap of exactly one day", () => {
      // Ten scorable times; the newest 35% start at index 6, which is only the
      // 6-day review if the one-day gap counts (index 3 of 10 at 65%).
      expect(holdOutCutoff(histories, 0.65)).toBe(d(6));
    });
    it("is infinite when nothing is scorable", () => {
      expect(holdOutCutoff([], 0.2)).toBe(Number.POSITIVE_INFINITY);
      const onlyFirsts: CardHistory[] = [{ key: "x", reviews: [{ rating: "good", elapsedDays: 5, at: d(1) }, { rating: "good", elapsedDays: 0.4, at: d(2) }] }];
      expect(holdOutCutoff(onlyFirsts)).toBe(Number.POSITIVE_INFINITY);
    });
  });

  describe("clampWeights repairs a non-finite weight", () => {
    it("turns NaN and both infinities into finite, in-bounds weights", () => {
      const w = [...W]; w[3] = Number.NaN; w[4] = Number.POSITIVE_INFINITY; w[20] = Number.NEGATIVE_INFINITY;
      const c = clampWeights(w);
      for (const i of [3, 4, 20]) {
        expect(Number.isFinite(c[i]), `w${i}`).toBe(true);
        expect(c[i]).toBeGreaterThanOrEqual(PARAMETER_BOUNDS[i][0]);
        expect(c[i]).toBeLessThanOrEqual(PARAMETER_BOUNDS[i][1]);
      }
    });
  });

  /** A learner who only ever answers Good or Again: no Hard, Easy or Again-on-first-sight. */
  function goodOrAgain(truth: readonly number[], cards: number, reviews: number, seed: number): ReviewLogRow[] {
    const rand = prng(seed);
    const rows: ReviewLogRow[] = [];
    for (let c = 0; c < cards; c++) {
      let state: ReturnType<typeof nextMemoryState> | null = null;
      let at = T0 + Math.floor(rand() * 20) * DAY;
      let elapsed = 0;
      for (let i = 0; i < reviews; i++) {
        const rating: Rating = !state ? "good" : rand() < retrievability(elapsed, state.stability, truth) ? "good" : "again";
        rows.push({ deck: "word", card_id: `c${c}`, direction: "recognition", rating, reviewed_at: new Date(at).toISOString() });
        state = nextMemoryState(truth, state, rating, elapsed);
        elapsed = Math.max(1, Math.round(state.stability * (0.6 + rand() * 0.8)));
        at += elapsed * DAY;
      }
    }
    return rows;
  }

  describe("fitWeights", () => {
    it("reports nothing to fit when no review is scorable, and hands back the clamped start", () => {
      const out = fitWeights([]);
      expect(Number.isNaN(out.loss)).toBe(true);
      expect(out.weights).toEqual(clampWeights(W));
      const single = fitWeights([{ key: "k", reviews: [{ rating: "good", elapsedDays: 0, at: T0 }] }], { stepFractions: [0.2] });
      expect(single.weights).toEqual(clampWeights(W));
    });

    it("trains only on reviews before `before`: corrupting later reviews changes nothing", () => {
      const h = buildHistories(simulate(W, 60, 6, 21));
      const cutoff = holdOutCutoff(h);
      const flipped: CardHistory[] = h.map((c) => ({
        ...c,
        reviews: c.reviews.map((r) => (r.at >= cutoff ? { ...r, rating: r.rating === "again" ? "easy" : "again" } : r)),
      }));
      expect(countReviews(flipped)).toBe(countReviews(h));
      const a = fitWeights(h, { before: cutoff, stepFractions: [0.2] });
      const b = fitWeights(flipped, { before: cutoff, stepFractions: [0.2] });
      expect(b.weights).toEqual(a.weights);
      expect(b.loss).toBeCloseTo(a.loss, 12);
      // And the reported loss is the training loss, not the full-history loss.
      expect(a.loss).toBeCloseTo(logLoss(h, a.weights, { before: cutoff }), 12);
      expect(a.loss).not.toBeCloseTo(logLoss(h, a.weights), 6);
    });

    it("returns in-bounds weights that move from the start and do not raise the loss", () => {
      const h = buildHistories(simulate(W, 80, 6, 4));
      const start = clampWeights(W);
      const { weights, loss } = fitWeights(h, { stepFractions: [0.2] });
      weights.forEach((v, i) => {
        expect(v, `w${i}`).toBeGreaterThanOrEqual(PARAMETER_BOUNDS[i][0]);
        expect(v, `w${i}`).toBeLessThanOrEqual(PARAMETER_BOUNDS[i][1]);
      });
      expect(weights.some((v, i) => v !== start[i])).toBe(true);
      expect(loss).toBeLessThanOrEqual(logLoss(h, start) + 1e-12);
    });

    it("can move a weight down: a steeper-forgetting learner pulls some weights below their start", () => {
      const steeper = [...W]; steeper[20] = 0.4;
      const h = buildHistories(simulate(steeper, 150, 7, 3));
      const { weights, loss } = fitWeights(h, { stepFractions: [0.2, 0.08] });
      expect(weights.some((v, i) => v < clampWeights(W)[i] - 1e-9)).toBe(true);
      expect(loss).toBeLessThan(logLoss(h, W));
    });

    it("leaves a weight the history never touches where it started", () => {
      // Good-then-Good-or-Again only: w0, w1, w3 (initial stability of Again,
      // Hard, Easy), w15 (Hard penalty) and w16 (Easy bonus) cannot change the
      // loss, so descent must not drift them on a tie.
      const h = buildHistories(goodOrAgain(W, 60, 7, 8));
      expect(countReviews(h)).toBeGreaterThan(300);
      const start = clampWeights(W);
      const { weights } = fitWeights(h, { stepFractions: [0.2, 0.08] });
      for (const i of [0, 1, 3, 15, 16]) expect(weights[i], `w${i}`).toBe(start[i]);
    });
  });

  describe("fitFromLog", () => {
    it("fits at exactly minReviews and refuses one review short", () => {
      const rows = simulate(W, 30, 6, 9);
      const n = countReviews(buildHistories(rows));
      expect(fitFromLog(rows, { minReviews: n }).status).not.toBe("too-few");
      const short = fitFromLog(rows, { minReviews: n + 1 });
      expect(short.status).toBe("too-few");
      expect(short.reviews).toBe(n);
    });

    it("reports too-few, not kept-defaults, when enough reviews exist but none is scorable", () => {
      const rows = [0, 1, 2, 3, 4].map((i) => row({ card_id: `c${i}` }));
      const out = fitFromLog(rows, { minReviews: 5 });
      expect(out).toEqual({ status: "too-few", reviews: 5 });
    });

    it("judges stock and fitted weights on the held-out newest slice, fitting on the rest", () => {
      const stronger = [...W]; stronger[8] += 0.7;
      const rows = simulate(stronger, 60, 6, 5);
      const out = fitFromLog(rows, { minReviews: 100 });
      const h = buildHistories(rows);
      const cutoff = holdOutCutoff(h);
      const stock = logLoss(h, W, { after: cutoff });
      const fitted = logLoss(h, fitWeights(h, { before: cutoff }).weights, { after: cutoff });
      expect(out.stockLoss).toBeCloseTo(stock, 12);
      expect(out.fittedLoss).toBeCloseTo(fitted, 12);
      expect(out.status).toBe("fitted");
      expect(out.fittedLoss!).toBeLessThan(out.stockLoss!);
      expect(out.improvement).toBeCloseTo((stock - fitted) / stock, 12);
    });
  });
});

describe("stored fits and their model revision", () => {
  const stock = [...FSRS6_DEFAULT_WEIGHTS];
  const stale = stock.map((w, i) => (i === 17 ? 0 : w)); // same-day Again used to raise S
  const easyUnderGood = stock.map((w, i) => (i === 3 ? 1 : w)); // S0(Easy) < S0(Good)

  it("stores a new fit with the current revision, and reads it back", () => {
    expect(storedFit(stale)).toEqual({ revision: FIT_MODEL_REVISION, weights: stale });
    expect(FIT_MODEL_REVISION).toBe(2);
    expect(weightsFromStore(storedFit(stale))).toEqual(stale);
  });

  it("keeps a bare-array fit the guards do not touch", () => {
    expect(weightsFromStore(stock)).toEqual(stock);
  });

  it("drops a bare-array fit whose replay the guards change", () => {
    expect(weightsFromStore(stale)).toBeNull();
    expect(weightsFromStore(easyUnderGood)).toBeNull();
    expect(weightsFromStore(stock.map((w, i) => (i === 17 ? -1 : w)))).toBeNull();
    // The same vectors fitted under revision 2 were scored on today's replay.
    expect(weightsFromStore({ revision: 2, weights: easyUnderGood })).toEqual(easyUnderGood);
  });

  it("reads nothing it cannot vouch for", () => {
    for (const raw of [null, undefined, 7, "x", {}, { weights: stock }, { revision: 3, weights: stock },
      { revision: 1.5, weights: stock }, { revision: 0, weights: stock }, [1, 2, 3], { revision: 2, weights: [1, 2] },
      { revision: 2, weights: stock.map((w, i) => (i === 4 ? "seven" : w)) }]) {
      expect(weightsFromStore(raw), JSON.stringify(raw)).toBeNull();
    }
  });
});
