import { describe, it, expect } from "vitest";
import {
  calculateNextReview,
  calibrationMultiplier,
  getIntervalDisplay,
  estimateNextInterval,
  elapsedDaysSince,
  MIN_REVIEWS_TO_CALIBRATE,
  FSRS6_DEFAULT_WEIGHTS,
  fuzzInterval,
  nextMemoryState,
  WEIGHT_COUNT,
  resolveWeights,
  replayChangedByGuards,
  retrievability,
  decayOf,
} from "@/lib/spacedRepetition";
import type { Rating } from "@/lib/spacedRepetition";

describe("FSRS-6 spacedRepetition", () => {
  describe("calculateNextReview - new cards", () => {
    it("returns short interval for 'again' on new card", () => {
      const result = calculateNextReview("again", 0, 5, 0, 0);
      expect(result.intervalDays).toBeLessThan(1);
      expect(result.repetitions).toBe(0); // still in learning
      expect(result.stability).toBeGreaterThan(0);
    });

    it("graduates to review on 'good' for new card", () => {
      const result = calculateNextReview("good", 0, 5, 0, 0);
      expect(result.intervalDays).toBeGreaterThanOrEqual(1);
      expect(result.repetitions).toBe(1);
    });

    it("assigns higher initial stability for 'easy'", () => {
      const good = calculateNextReview("good", 0, 5, 0, 0);
      const easy = calculateNextReview("easy", 0, 5, 0, 0);
      expect(easy.stability).toBeGreaterThan(good.stability);
      expect(easy.intervalDays).toBeGreaterThanOrEqual(4);
    });
  });

  describe("calculateNextReview - established cards", () => {
    it("increases stability on 'good' review", () => {
      const result = calculateNextReview("good", 5, 5, 5, 3);
      expect(result.stability).toBeGreaterThan(5);
      expect(result.intervalDays).toBeGreaterThan(5);
    });

    it("resets interval on 'again' for established card", () => {
      const result = calculateNextReview("again", 10, 5, 10, 5);
      expect(result.intervalDays).toBeLessThan(1);
      // Repetitions preserved (not reset to 0)
      expect(result.repetitions).toBe(5);
    });

    it("hard gives shorter interval than good", () => {
      const hard = calculateNextReview("hard", 10, 5, 10, 5);
      const good = calculateNextReview("good", 10, 5, 10, 5);
      expect(hard.stability).toBeLessThan(good.stability);
    });
  });

  describe("same-day re-reviews (short-term memory)", () => {
    // The regression this guards: a card re-rated minutes after its last
    // review (relearn queue, lesson quiz, impatient learner) had
    // retrievability ≈ 1, so the FSRS-4.5 growth term collapsed to zero and
    // Hard, Good and Easy all produced the *identical* interval — the
    // "every button says 13d" bug. The short-term formula keeps the ratings
    // meaningful.
    const MINUTES_AGO = 5 / 1440;

    it("keeps the ratings ordered minutes after a review: hard ≤ good < easy, again below all", () => {
      // FSRS-6 floors a same-day *success* at ×1, so on a mature card Hard
      // and Good can tie (neither is evidence the memory changed); Easy still
      // grows it and Again still shrinks it. What must never come back is the
      // FSRS-4.5 collapse where all three successes and the failure were one
      // number.
      const again = calculateNextReview("again", 15, 5, 15, 1, MINUTES_AGO);
      const hard = calculateNextReview("hard", 15, 5, 15, 1, MINUTES_AGO);
      const good = calculateNextReview("good", 15, 5, 15, 1, MINUTES_AGO);
      const easy = calculateNextReview("easy", 15, 5, 15, 1, MINUTES_AGO);
      expect(again.stability).toBeLessThan(hard.stability);
      expect(hard.stability).toBeLessThanOrEqual(good.stability);
      expect(good.stability).toBeLessThan(easy.stability);
      expect(good.intervalDays).toBeLessThan(easy.intervalDays);
    });

    it("never shrinks stability on a same-day success, and grows it on easy", () => {
      // FSRS-6 floors a same-day Hard/Good/Easy at ×1: re-rating Hard minutes
      // after Good is not evidence the memory got weaker. (FSRS-5 shrank it.)
      const hard = calculateNextReview("hard", 15, 5, 15, 1, MINUTES_AGO);
      const easy = calculateNextReview("easy", 15, 5, 15, 1, MINUTES_AGO);
      expect(hard.stability).toBeGreaterThanOrEqual(15);
      expect(easy.stability).toBeGreaterThan(15);
    });

    it("still shrinks stability on a same-day again", () => {
      const again = calculateNextReview("again", 15, 5, 15, 1, MINUTES_AGO);
      expect(again.stability).toBeLessThan(15);
    });

    it("grows a small stability proportionally more than a large one (the S^-w19 term)", () => {
      const small = calculateNextReview("good", 2, 5, 2, 1, MINUTES_AGO);
      const large = calculateNextReview("good", 60, 5, 60, 1, MINUTES_AGO);
      expect(small.stability / 2).toBeGreaterThan(large.stability / 60);
    });

    it("grows stability far less same-day than across a full interval", () => {
      // A second Good minutes later is weak evidence; a Good after the full
      // interval elapsed is strong evidence. The schedule must reflect that.
      const sameDay = calculateNextReview("good", 10, 5, 10, 3, MINUTES_AGO);
      const onSchedule = calculateNextReview("good", 10, 5, 10, 3, 10);
      expect(sameDay.stability).toBeLessThan(onSchedule.stability);
    });

    it("uses the relearning step for a same-day 'again' on a graduated card", () => {
      const result = calculateNextReview("again", 10, 5, 10, 3, MINUTES_AGO);
      expect(result.intervalDays).toBeLessThan(1);
      expect(result.stability).toBeLessThan(10);
      expect(result.repetitions).toBe(3);
    });
  });

  describe("learning-phase memory state", () => {
    it("keeps the state from a failed first rating instead of re-initialising", () => {
      // New card rated Again (1-minute step), then Good when it comes back.
      // The old code saw repetitions === 0 and re-initialised stability as if
      // the card had never been seen — a first-sight Good and a
      // failed-then-recovered card got the same 3-day interval.
      const failed = calculateNextReview("again", 0, 5, 0, 0);
      const recovered = calculateNextReview(
        "good", failed.stability, failed.difficulty, failed.intervalDays, failed.repetitions, 2 / 1440,
      );
      const freshGood = calculateNextReview("good", 0, 5, 0, 0);
      expect(recovered.stability).toBeLessThan(freshGood.stability);
      expect(recovered.repetitions).toBe(1); // graduates, but from its own state
    });

    it("schedules a card recovered minutes after a lapse at least a day out, never at once", () => {
      // Again on first sight, Good when it comes back: a stability of about a
      // quarter of a day, which the interval used to round to 0, so the card
      // was due the moment it was rated and served again in the session.
      const failed = calculateNextReview("again", 0, 5, 0, 0);
      const recovered = calculateNextReview(
        "good", failed.stability, failed.difficulty, failed.intervalDays, failed.repetitions, 2 / 1440,
      );
      expect(recovered.stability).toBeLessThan(0.5);
      expect(recovered.intervalDays).toBe(1);
      expect(recovered.nextReviewAt.getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    });

    it("schedules every recall at least a day out, whatever the stability or the target", () => {
      // Hard on a graduated card with a small stability, and Good at a 97%
      // target: both rounded to a 0-day interval before.
      expect(calculateNextReview("hard", 0.3, 7, 0, 2, 2 / 1440).intervalDays).toBe(1);
      expect(calculateNextReview("good", 0.8, 5, 1, 3, 0.8, { desiredRetention: 0.97 }).intervalDays).toBeGreaterThanOrEqual(1);
      // A stability that already gives a day or more is untouched.
      expect(calculateNextReview("good", 10, 5, 10, 3, 10).intervalDays).toBeGreaterThan(1);
    });

    it("schedules a graduated card relearned minutes after a lapse at least a day out", () => {
      // The relearning path: a graduated card lapses to the 10-minute step,
      // and a Good when it comes back leaves a stability under half a day.
      const lapsed = calculateNextReview("again", 1, 6, 1, 2, 1);
      expect(lapsed.intervalDays).toBeLessThan(1);
      const relearned = calculateNextReview(
        "good", lapsed.stability, lapsed.difficulty, lapsed.intervalDays, lapsed.repetitions, 10 / 1440,
      );
      expect(relearned.stability).toBeLessThan(0.5);
      expect(relearned.intervalDays).toBeGreaterThanOrEqual(1);
    });

    it("repeats the learning step on 'hard' without graduating", () => {
      const first = calculateNextReview("hard", 0, 5, 0, 0);
      const second = calculateNextReview(
        "hard", first.stability, first.difficulty, first.intervalDays, first.repetitions, 5 / 1440,
      );
      expect(second.intervalDays).toBeLessThan(1);
      expect(second.repetitions).toBe(0);
    });

    it("treats a legacy default row (ease 2.5, never reviewed) as a new card", () => {
      // Pre-FSRS rows carry the SM-2 column default with no last_reviewed_at;
      // elapsedDays is therefore undefined and the row must schedule exactly
      // like a first exposure, not as an established 2.5-day card.
      const legacy = calculateNextReview("good", 2.5, 5, 0, 0);
      const fresh = calculateNextReview("good", 0, 5, 0, 0);
      expect(legacy.stability).toBeCloseTo(fresh.stability, 4);
      expect(legacy.intervalDays).toBe(fresh.intervalDays);
    });
  });

  describe("the answers in order", () => {
    // As ts-fsrs orders them: Hard no later than Good, Easy a day past Good,
    // and on a card in review Good a day past Hard. The one-day floor (and a
    // same-day success floored at ×1) would otherwise put two of them on the
    // same day, and the learner's choice between them would mean nothing.
    const all = (
      s: number,
      d: number,
      reps: number,
      lastInterval: number,
      elapsed: number,
      options?: Parameters<typeof calculateNextReview>[6],
    ) => {
      const days = (rating: Rating) => calculateNextReview(rating, s, d, lastInterval, reps, elapsed, options).intervalDays;
      return { hard: days("hard"), good: days("good"), easy: days("easy") };
    };

    it("keeps Good < Easy on a graduated card relearned minutes after a lapse, with no Hard push", () => {
      // Off the 10-minute relearning step (stored as a 0-day interval) the
      // card is not in review: ts-fsrs schedules it in its learning state,
      // where Good is not pushed past Hard. Stability about 0.3: every success
      // used to round to 0 (or, floored alone, to the same 1 day).
      const { hard, good, easy } = all(0.3, 7, 2, 0, 10 / 1440);
      expect(hard).toBe(1);
      expect(good).toBe(1);
      expect(easy).toBe(2);
    });

    it("keeps the Good a lapsed card is relearned with where the model puts it", () => {
      // The common case after a lapse: a graduated card at 13 days lapses on
      // time and is rated Good on the relearn pass. Pushing Good past Hard
      // there scheduled it a day later than ts-fsrs, below the target.
      const lapsed = calculateNextReview("again", 13, 5, 13, 4, 13);
      const relearned = calculateNextReview(
        "good", lapsed.stability, lapsed.difficulty, lapsed.intervalDays, lapsed.repetitions, 10 / 1440,
      );
      expect(relearned.intervalDays).toBe(Math.max(1, Math.round(relearned.stability)));
    });

    it("keeps Hard < Good < Easy on a card in review with a small stability, rated again minutes later", () => {
      // 1 / 1 / 1 before the ordering: the floor put all three on a day.
      const { hard, good, easy } = all(0.3, 7, 2, 1, 5 / 1440);
      expect(hard).toBeLessThan(good);
      expect(good).toBeLessThan(easy);
    });

    it("keeps Good < Easy on a card still learning, where Hard is a step", () => {
      const learning = calculateNextReview("again", 0, 5, 0, 0);
      const good = calculateNextReview("good", learning.stability, learning.difficulty, learning.intervalDays, 0, 2 / 1440);
      const easy = calculateNextReview("easy", learning.stability, learning.difficulty, learning.intervalDays, 0, 2 / 1440);
      expect(good.intervalDays).toBe(1);
      expect(easy.intervalDays).toBeGreaterThan(good.intervalDays);
    });

    it("keeps them apart on a mature card minutes after a review, where Hard and Good tie in stability", () => {
      const { hard, good, easy } = all(15, 5, 1, 15, 5 / 1440);
      expect(hard).toBeLessThan(good);
      expect(good).toBeLessThan(easy);
    });

    it("leaves an on-time review's intervals where the model and the fuzz put them", () => {
      // On time, the three are far apart and the ordering moves nothing: each
      // is the stability scaled and fuzzed, computed here independently.
      const fuzzed = (rating: Rating, seed: string) =>
        fuzzInterval(
          Math.max(1, Math.round(nextMemoryState(FSRS6_DEFAULT_WEIGHTS, { stability: 20, difficulty: 5 }, rating, 20).stability)),
          seed,
        );
      for (const seed of ["a", "b", "c", "d"]) {
        const { hard, good, easy } = all(20, 5, 4, 20, 20, { fuzzSeed: seed });
        expect([hard, good, easy]).toEqual([fuzzed("hard", seed), fuzzed("good", seed), fuzzed("easy", seed)]);
        expect(hard).toBeLessThan(good);
        expect(good).toBeLessThan(easy);
      }
    });

    it("never moves the stability, only the interval", () => {
      // A card in review (last interval a day) rated again minutes later.
      const ordered = calculateNextReview("good", 0.3, 7, 1, 2, 5 / 1440);
      const hard = calculateNextReview("hard", 0.3, 7, 1, 2, 5 / 1440);
      expect(ordered.stability).toBeLessThan(0.5);
      expect(ordered.intervalDays).toBe(hard.intervalDays + 1);
    });
  });

  describe("lapses", () => {
    it("never raises stability on 'again', however overdue the review", () => {
      // The raw forget formula can exceed the current stability for a card
      // with low S reviewed very late; FSRS-5 caps it at the pre-lapse value.
      const result = calculateNextReview("again", 0.5, 5, 1, 3, 30);
      expect(result.stability).toBeLessThanOrEqual(0.5);
    });
  });

  describe("getIntervalDisplay", () => {
    it("formats minutes correctly", () => {
      // Under a minute shows "< 1د"; the learning steps (1, 5 and 10
      // minutes) show as themselves. The cutoff was 1/60 of a day (24
      // minutes), so all three used to show "< 1د".
      expect(getIntervalDisplay(0.5 / 1440)).toBe("< 1د");
      expect(getIntervalDisplay(1 / 1440)).toBe("1د");
      expect(getIntervalDisplay(5 / 1440)).toBe("5د");
      expect(getIntervalDisplay(10 / 1440)).toBe("10د");
      expect(getIntervalDisplay(30 / 1440)).toBe("30د");
    });

    it("formats days correctly", () => {
      expect(getIntervalDisplay(1)).toBe("1ي");
      expect(getIntervalDisplay(7)).toBe("7ي");
    });

    it("formats months correctly", () => {
      expect(getIntervalDisplay(60)).toBe("2ش");
    });
  });

  describe("estimateNextInterval", () => {
    it("returns a string for any rating", () => {
      const ratings: Rating[] = ["again", "hard", "good", "easy"];
      for (const r of ratings) {
        const display = estimateNextInterval(r, 5, 5, 5, 3);
        expect(typeof display).toBe("string");
        expect(display.length).toBeGreaterThan(0);
      }
    });
  });

  describe("difficulty persistence", () => {
    // The regression this guards: difficulty used to be a constant 5.0 at every
    // call site, so the FSRS difficulty term never moved. It must now respond to
    // the rating and accumulate when fed back in.
    it("returns a difficulty in the valid 1–10 range", () => {
      const result = calculateNextReview("good", 5, 5, 5, 3);
      expect(result.difficulty).toBeGreaterThanOrEqual(1);
      expect(result.difficulty).toBeLessThanOrEqual(10);
    });

    it("raises difficulty on 'again' and lowers it on 'easy' from the same state", () => {
      const again = calculateNextReview("again", 5, 5, 5, 3);
      const easy = calculateNextReview("easy", 5, 5, 5, 3);
      expect(again.difficulty).toBeGreaterThan(easy.difficulty);
    });

    it("accumulates difficulty across repeated hard reviews when fed back in", () => {
      // Simulate a genuinely hard card reviewed several times, threading the
      // returned difficulty back in (what the fixed call sites now persist).
      let difficulty = 5;
      let stability = 5;
      let repetitions = 3;
      const first = difficulty;
      for (let i = 0; i < 4; i++) {
        const r = calculateNextReview("hard", stability, difficulty, Math.round(stability), repetitions);
        difficulty = r.difficulty;
        stability = r.stability;
        repetitions = r.repetitions;
      }
      // Had difficulty stayed pinned at 5.0 (the old bug), this would be unchanged.
      expect(difficulty).toBeGreaterThan(first);
    });
  });

  describe("real elapsed time", () => {
    // The regression this guards: elapsed time used to be faked as the scheduled
    // interval, so an overdue review was scheduled identically to an on-time one.
    it("grows stability less when a recall happens overdue than on schedule", () => {
      const stability = 10;
      const interval = 10;
      const onSchedule = calculateNextReview("good", stability, 5, interval, 5, interval);
      const overdue = calculateNextReview("good", stability, 5, interval, 5, interval * 5);
      // Lower retrievability at review time (overdue) yields a larger stability
      // increase in FSRS — the key is that the two are no longer identical.
      expect(overdue.stability).not.toBeCloseTo(onSchedule.stability, 5);
    });

    it("falls back to the scheduled interval when elapsedDays is omitted", () => {
      const withProxy = calculateNextReview("good", 10, 5, 10, 5);
      const withExplicit = calculateNextReview("good", 10, 5, 10, 5, 10);
      expect(withProxy.stability).toBeCloseTo(withExplicit.stability, 5);
    });
  });

  describe("elapsedDaysSince", () => {
    it("returns undefined for null/empty/invalid input", () => {
      expect(elapsedDaysSince(null)).toBeUndefined();
      expect(elapsedDaysSince(undefined)).toBeUndefined();
      expect(elapsedDaysSince("not-a-date")).toBeUndefined();
    });

    it("returns roughly the number of days since the timestamp", () => {
      const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      const elapsed = elapsedDaysSince(threeDaysAgo);
      expect(elapsed).toBeGreaterThan(2.9);
      expect(elapsed).toBeLessThan(3.1);
    });

    it("never returns a negative value for a future timestamp", () => {
      const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      expect(elapsedDaysSince(future)).toBe(0);
    });
  });

  describe("FSRS-6 weights", () => {
    it("ships the stock 21-weight set", () => {
      expect(FSRS6_DEFAULT_WEIGHTS).toHaveLength(WEIGHT_COUNT);
      expect(FSRS6_DEFAULT_WEIGHTS[20]).toBeCloseTo(0.1542, 4);
    });

    it("keeps R(S, S) = 0.9 for any decay — the curve is rescaled, not redefined", () => {
      for (const w20 of [0.05, 0.1542, 0.5, 0.9]) {
        const w = [...FSRS6_DEFAULT_WEIGHTS]; w[20] = w20;
        expect(retrievability(10, 10, w)).toBeCloseTo(0.9, 6);
      }
      expect(decayOf(FSRS6_DEFAULT_WEIGHTS)).toBeLessThan(0);
    });

    it("ignores a weight vector of the wrong length or with a bad entry, whole", () => {
      expect(resolveWeights(null)).toBe(FSRS6_DEFAULT_WEIGHTS);
      expect(resolveWeights([1, 2, 3])).toBe(FSRS6_DEFAULT_WEIGHTS);
      const nan = [...FSRS6_DEFAULT_WEIGHTS]; nan[8] = Number.NaN;
      expect(resolveWeights(nan)).toBe(FSRS6_DEFAULT_WEIGHTS);
      const zeroDecay = [...FSRS6_DEFAULT_WEIGHTS]; zeroDecay[20] = 0;
      expect(resolveWeights(zeroDecay)).toBe(FSRS6_DEFAULT_WEIGHTS);
      const fine = [...FSRS6_DEFAULT_WEIGHTS];
      expect(resolveWeights(fine)).toBe(fine);
    });

    it("schedules differently on a learner's own weights", () => {
      const stock = calculateNextReview("good", 40, 5, 40, 6, 40);
      const strongerMemory = [...FSRS6_DEFAULT_WEIGHTS]; strongerMemory[8] += 0.5;
      const fitted = calculateNextReview("good", 40, 5, 40, 6, 40, { weights: strongerMemory });
      expect(fitted.stability).toBeGreaterThan(stock.stability);
      expect(fitted.intervalDays).toBeGreaterThan(stock.intervalDays);
    });

    it("caps post-lapse stability strictly below the pre-lapse value", () => {
      const w = FSRS6_DEFAULT_WEIGHTS;
      const cap = 50 / Math.exp(w[17] * w[18]);
      // An absurdly overdue lapse would otherwise compute a large S′.
      const lapse = calculateNextReview("again", 50, 1, 50, 8, 1000);
      expect(lapse.stability).toBeLessThanOrEqual(cap + 1e-4);
      expect(lapse.stability).toBeLessThan(50);
    });
  });

  describe("personalisation (C2)", () => {
    // A mature card: high stability so intervals are long enough to measure.
    const MATURE = { stability: 40, difficulty: 5, interval: 40, reps: 6 } as const;

    const schedule = (options?: Parameters<typeof calculateNextReview>[6]) =>
      calculateNextReview("good", MATURE.stability, MATURE.difficulty, MATURE.interval, MATURE.reps, 40, options);

    it("changes nothing at the default 90% target with no fuzz seed", () => {
      // The dial and the fuzz are strictly additive: a caller that passes no
      // options gets the exact historical schedule.
      expect(schedule().intervalDays).toBe(schedule({ desiredRetention: 0.9 }).intervalDays);
    });

    it("stretches intervals when the learner accepts more forgetting", () => {
      const standard = schedule({ desiredRetention: 0.9 }).intervalDays;
      const lighter = schedule({ desiredRetention: 0.85 }).intervalDays;
      const intense = schedule({ desiredRetention: 0.95 }).intervalDays;
      expect(lighter).toBeGreaterThan(standard);
      expect(intense).toBeLessThan(standard);
    });

    it("does not change the memory model, only the schedule", () => {
      // Stability is what the learner's memory is estimated to be; the dial
      // must never rewrite that estimate, or switching back would corrupt
      // every card it touched.
      expect(schedule({ desiredRetention: 0.8 }).stability).toBe(schedule().stability);
    });

    it("clamps an absurd retention target", () => {
      const floor = schedule({ desiredRetention: 0.1 }).intervalDays;
      expect(floor).toBe(schedule({ desiredRetention: 0.7 }).intervalDays);
    });

    it("fuzzes deterministically: same card, same interval, same answer", () => {
      const a = schedule({ fuzzSeed: "card-1" }).intervalDays;
      const b = schedule({ fuzzSeed: "card-1" }).intervalDays;
      expect(a).toBe(b);
    });

    it("spreads different cards apart", () => {
      // Not every pair of seeds lands apart (5% of a short interval rounds to
      // zero for some hashes), but across many cards the spread must be real —
      // that is the whole point of load balancing.
      const intervals = new Set(
        Array.from({ length: 30 }, (_, i) => schedule({ fuzzSeed: `card-${i}` }).intervalDays),
      );
      expect(intervals.size).toBeGreaterThan(1);
    });

    it("keeps fuzz inside ±5% of the base interval", () => {
      const base = schedule().intervalDays;
      for (let i = 0; i < 30; i++) {
        const fuzzed = schedule({ fuzzSeed: `card-${i}` }).intervalDays;
        expect(Math.abs(fuzzed - base)).toBeLessThanOrEqual(Math.max(1, Math.round(base * 0.05)));
      }
    });

    it("never fuzzes learning steps", () => {
      // Sub-3-day intervals are meant to be precise; a 1-minute relearning
      // step must not wobble.
      const result = calculateNextReview("again", 0, 5, 0, 0, undefined, { fuzzSeed: "card-1" });
      expect(result.intervalDays).toBe(calculateNextReview("again", 0, 5, 0, 0).intervalDays);
    });

    it("previews match scheduling when given the same options", () => {
      const preview = estimateNextInterval("good", MATURE.stability, MATURE.difficulty, MATURE.interval, MATURE.reps, 40, {
        desiredRetention: 0.85,
      });
      const actual = calculateNextReview("good", MATURE.stability, MATURE.difficulty, MATURE.interval, MATURE.reps, 40, {
        desiredRetention: 0.85,
      });
      expect(preview).toBe(getIntervalDisplay(actual.intervalDays));
    });
  });
});

/**
 * The per-learner interval calibration.
 *
 * The stakes are asymmetric: leaving a learner on the stock parameters costs
 * a little efficiency, while a wrong correction actively schedules worse than
 * doing nothing. So most of what follows pins the guardrails, not the curve.
 */
describe("calibrationMultiplier", () => {
  const ENOUGH = 1000;

  it("stays exactly 1 until there is enough evidence", () => {
    // A learner recalling far above target still gets no correction while the
    // sample is thin — the measurement, not the memory, is what's uncertain.
    expect(calibrationMultiplier(0.97, 0.9, 0)).toBe(1);
    expect(calibrationMultiplier(0.97, 0.9, MIN_REVIEWS_TO_CALIBRATE - 1)).toBe(1);
    expect(calibrationMultiplier(0.97, 0.9, MIN_REVIEWS_TO_CALIBRATE)).not.toBe(1);
  });

  it("is 1 when the learner hits their target exactly", () => {
    expect(calibrationMultiplier(0.9, 0.9, ENOUGH)).toBeCloseTo(1, 6);
    // And at a non-default target: the comparison is against what they asked
    // for, not against 90%.
    expect(calibrationMultiplier(0.8, 0.8, ENOUGH)).toBeCloseTo(1, 6);
  });

  it("stretches intervals for memory stronger than the defaults assume", () => {
    expect(calibrationMultiplier(0.95, 0.9, ENOUGH)).toBeGreaterThan(1);
  });

  it("shortens intervals when recall falls short of the target", () => {
    expect(calibrationMultiplier(0.82, 0.9, ENOUGH)).toBeLessThan(1);
  });

  it("moves further as evidence accumulates", () => {
    const early = calibrationMultiplier(0.95, 0.9, 200);
    const later = calibrationMultiplier(0.95, 0.9, 5000);
    // Shrinkage: the same measurement earns a bigger correction once it rests
    // on more reviews, rather than lurching the moment the gate opens.
    expect(later).toBeGreaterThan(early);
    expect(early).toBeGreaterThan(1);
  });

  it("never moves a schedule beyond the clamp, however extreme the input", () => {
    for (const observed of [0.5, 0.6, 0.98, 0.99, 1]) {
      const m = calibrationMultiplier(observed, 0.9, 100000);
      expect(m).toBeGreaterThanOrEqual(0.7);
      expect(m).toBeLessThanOrEqual(1.5);
    }
  });

  it("refuses to act on numbers it cannot use", () => {
    expect(calibrationMultiplier(undefined, 0.9, ENOUGH)).toBe(1);
    expect(calibrationMultiplier(NaN, 0.9, ENOUGH)).toBe(1);
    expect(calibrationMultiplier(0.95, 0.9, NaN)).toBe(1);
    // 0% recall is a broken measurement, not a signal to collapse intervals.
    expect(calibrationMultiplier(0, 0.9, ENOUGH)).toBeGreaterThanOrEqual(0.7);
  });
});

describe("calibration applied to scheduling", () => {
  const established = (options?: Parameters<typeof calculateNextReview>[6]) =>
    calculateNextReview("good", 50, 5, 50, 5, 50, options);

  it("leaves intervals untouched at a multiplier of 1", () => {
    expect(established({ stabilityMultiplier: 1 }).intervalDays).toBe(
      established().intervalDays,
    );
  });

  it("lengthens and shortens the interval with the multiplier", () => {
    const base = established().intervalDays;
    expect(established({ stabilityMultiplier: 1.4 }).intervalDays).toBeGreaterThan(base);
    expect(established({ stabilityMultiplier: 0.75 }).intervalDays).toBeLessThan(base);
  });

  it("does not touch the stored stability", () => {
    // The correction is a scheduling-time adjustment, so recalibrating later
    // must not have corrupted the model's own estimate of memory.
    expect(established({ stabilityMultiplier: 1.4 }).stability).toBe(
      established().stability,
    );
  });

  it("clamps a nonsense multiplier rather than trusting it", () => {
    const wild = established({ stabilityMultiplier: 99 }).intervalDays;
    const capped = established({ stabilityMultiplier: 1.5 }).intervalDays;
    expect(wild).toBe(capped);
    expect(established({ stabilityMultiplier: NaN }).intervalDays).toBe(
      established().intervalDays,
    );
  });
});

// ── Mutation survivors (must-not-break step 4) ───────────────────────────────
// Each block names the survivor group it kills. The FSRS-6 formulas are
// restated below, not read off the code under test, so a flipped operator in
// the code cannot also flip the oracle. NOTE: `reference()` mirrors THIS app's
// implementation, including the same-day short-term floor at `r >= 2` (the
// published FSRS-6 text uses `r >= 3`; which is intended is an open question)
// and the app's own `d <= 0 -> 5` and [0.1, 36500] bounds. It is a
// line-for-line check against operator flips, not an independent spec.
describe("mutation survivors: spacedRepetition", () => {
  const W = FSRS6_DEFAULT_WEIGHTS;
  const RATING_NUM: Record<Rating, number> = { again: 1, hard: 2, good: 3, easy: 4 };
  const clampD = (d: number) => Math.min(10, Math.max(1, d));
  const clampS = (s: number) => Math.min(36500, Math.max(0.1, s));

  /** FSRS-6 memory step under weights `w`, from the equations. */
  function reference(
    state: { stability: number; difficulty: number } | null,
    rating: Rating,
    elapsedIn: number,
    w: readonly number[] = W,
  ) {
    const decay = -w[20];
    const factor = Math.exp(Math.log(0.9) / decay) - 1;
    const R = (t: number, s: number) => Math.pow(1 + (factor * t) / s, decay);
    const D0 = (r: number) => clampD(w[4] - Math.exp(w[5] * (r - 1)) + 1);
    const r = RATING_NUM[rating];
    if (!state || !(state.stability > 0)) return { stability: clampS(w[r - 1]), difficulty: D0(r) };
    const s = clampS(state.stability);
    const d = state.difficulty > 0 ? state.difficulty : 5;
    const t = Math.max(elapsedIn, 0);
    const damped = d + -w[6] * (r - 3) * ((10 - d) / 9);
    const difficulty = clampD(w[7] * D0(4) + (1 - w[7]) * damped);
    let stability: number;
    if (t < 1) {
      const sinc = Math.exp(w[17] * (r - 3 + w[18])) * Math.pow(s, -w[19]);
      stability = clampS(s * (r >= 2 ? Math.max(sinc, 1) : sinc));
    } else if (r === 1) {
      const forget = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - R(t, s)));
      stability = clampS(Math.min(forget, s / Math.exp(w[17] * w[18])));
    } else {
      const grow = Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - R(t, s))) - 1);
      stability = clampS(s * (grow * (r === 2 ? w[15] : 1) * (r === 4 ? w[16] : 1) + 1));
    }
    return { stability, difficulty };
  }
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

  describe("nextMemoryState against the equations (difficulty, recall, forget, short-term, cap)", () => {
    it("matches the reference on a grid of states, ratings and gaps", () => {
      const ratings: Rating[] = ["again", "hard", "good", "easy"];
      for (const s of [0.05, 0.3, 2, 15, 90, 400]) {
        for (const d of [0, 2, 5, 8.5, 10]) {
          for (const elapsed of [0, 0.5, 0.999, 1, 2.5, 20, 200, 1000]) {
            for (const rating of ratings) {
              const got = nextMemoryState(W, { stability: s, difficulty: d }, rating, elapsed);
              const want = reference({ stability: s, difficulty: d }, rating, elapsed);
              const label = `s=${s} d=${d} t=${elapsed} ${rating}`;
              expect(near(got.stability, want.stability), `stability ${label}: ${got.stability} vs ${want.stability}`).toBe(true);
              expect(near(got.difficulty, want.difficulty), `difficulty ${label}: ${got.difficulty} vs ${want.difficulty}`).toBe(true);
            }
          }
        }
      }
    });

    it("uses the weights it is given, not the stock ones (a heavy mean-reversion weight and a high D0(4))", () => {
      const own = W.map((v, i) => (i === 4 ? 10 : i === 5 ? 0.1 : i === 7 ? 0.5 : v * 1.1));
      for (const rating of ["again", "hard", "good", "easy"] as Rating[]) {
        for (const elapsed of [0.5, 1, 30, 1000]) {
          for (const st of [{ stability: 3, difficulty: 6 }, { stability: 0.3, difficulty: 3 }]) {
            const got = nextMemoryState(own, st, rating, elapsed);
            const want = reference(st, rating, elapsed, own);
            expect(near(got.stability, want.stability), `stability ${rating} ${elapsed}`).toBe(true);
            expect(near(got.difficulty, want.difficulty), `difficulty ${rating} ${elapsed}`).toBe(true);
          }
        }
      }
      // D0(4) = 10 - e^0.3 + 1 = 9.65: the mean-reversion pull is w7 × that, not w7 / it.
      const d = nextMemoryState(own, { stability: 3, difficulty: 6 }, "good", 10).difficulty;
      expect(d).toBeCloseTo(0.5 * (10 - Math.exp(0.3) + 1) + 0.5 * 6, 9);
    });

    it("initialises a first exposure from the weights, for every rating", () => {
      for (const rating of ["again", "hard", "good", "easy"] as Rating[]) {
        const got = nextMemoryState(W, null, rating, 0);
        const want = reference(null, rating, 0);
        expect(got.stability).toBeCloseTo(want.stability, 9);
        expect(got.difficulty).toBeCloseTo(want.difficulty, 9);
      }
      // Anchors that do not depend on the restated formulas: D0(1) = w4, and
      // Easy's D0 falls off the bottom of the scale.
      expect(nextMemoryState(W, null, "again", 0).difficulty).toBeCloseTo(W[4], 9);
      expect(nextMemoryState(W, null, "easy", 0).difficulty).toBe(1);
    });

    it("treats a state with no stability as a first exposure, not as a card at the floor", () => {
      const fresh = nextMemoryState(W, null, "good", 3);
      expect(nextMemoryState(W, { stability: 0, difficulty: 5 }, "good", 3)).toEqual(fresh);
      expect(nextMemoryState(W, { stability: -2, difficulty: 5 }, "good", 3)).toEqual(fresh);
    });

    it("replaces a missing difficulty with 5 and uses a real one as given", () => {
      const at5 = nextMemoryState(W, { stability: 10, difficulty: 5 }, "good", 10);
      expect(nextMemoryState(W, { stability: 10, difficulty: 0 }, "good", 10)).toEqual(at5);
      expect(nextMemoryState(W, { stability: 10, difficulty: -3 }, "good", 10)).toEqual(at5);
      const at8 = nextMemoryState(W, { stability: 10, difficulty: 8 }, "good", 10);
      expect(at8.stability).toBeLessThan(at5.stability);
      expect(at8.difficulty).toBeGreaterThan(at5.difficulty);
    });

    it("takes the same-day path under one day and the forgetting-curve path from exactly one day", () => {
      const s = { stability: 15, difficulty: 5 };
      const under = nextMemoryState(W, s, "easy", 0.999).stability;
      const at = nextMemoryState(W, s, "easy", 1).stability;
      expect(near(under, reference(s, "easy", 0.999).stability)).toBe(true);
      expect(near(at, reference(s, "easy", 1).stability)).toBe(true);
      expect(under).not.toBeCloseTo(at, 3);
    });

    it("caps an Again at S / e^(w17*w18) when the raw forget value is larger", () => {
      // A long-overdue lapse of a fragile card: the raw formula would raise it.
      const got = nextMemoryState(W, { stability: 0.3, difficulty: 5 }, "again", 1000).stability;
      expect(got).toBeCloseTo(0.3 / Math.exp(W[17] * W[18]), 9);
    });
  });

  describe("resolveWeights", () => {
    it("ignores a vector that is too long, even when every entry is usable", () => {
      expect(resolveWeights([...W, 0.5])).toBe(W);
      expect(resolveWeights([...W, ...W])).toBe(W);
    });
  });

  describe("calibrationMultiplier on numbers it cannot use", () => {
    it("returns 1 for an infinite observed retention, not a clamped correction", () => {
      expect(calibrationMultiplier(Infinity, 0.9, 1000)).toBe(1);
      expect(calibrationMultiplier(-Infinity, 0.9, 1000)).toBe(1);
    });

    it("returns 1 when the ratio underflows to zero", () => {
      // A small w20 makes 1/decay huge. resolveWeights rejects a decay whose
      // power overflows at the lowest retention target (0.7), so the target's
      // power is always finite; the observed rate's, floored at 0.5, can still
      // overflow: finite / Infinity = 0.
      const flat = [...W]; flat[20] = 0.0006;
      expect(resolveWeights(flat)).toBe(flat);
      expect(calibrationMultiplier(0.5, 0.9, 1000, flat)).toBe(1);
      expect(calibrationMultiplier(0.5, 0.7, 1000, flat)).toBe(1);
      // 0.0004 no longer gets this far: it is the stock weights' multiplier.
      const flatter = [...W]; flatter[20] = 0.0004;
      expect(resolveWeights(flatter)).toBe(FSRS6_DEFAULT_WEIGHTS);
    });
  });

  describe("fuzzInterval", () => {
    it("is exact for an empty seed, no seed and anything under three days", () => {
      expect(fuzzInterval(30, "")).toBe(30);
      expect(fuzzInterval(30, undefined)).toBe(30);
      expect(fuzzInterval(1, "card")).toBe(1);
      expect(fuzzInterval(2, "card")).toBe(2);
    });

    it("moves some seeds down and some up, within ±5%", () => {
      const out = ["a", "b", "c", "d", "e", "f", "g", "h"].map((s) => fuzzInterval(100, s));
      expect(out.some((v) => v < 100)).toBe(true);
      expect(out.some((v) => v > 100)).toBe(true);
      out.forEach((v) => { expect(v).toBeGreaterThanOrEqual(95); expect(v).toBeLessThanOrEqual(105); });
    });
  });

  describe("calibration clamp on the caller's multiplier", () => {
    it("ignores infinite and non-numeric multipliers rather than clamping them", () => {
      const base = calculateNextReview("good", 40, 5, 40, 6, 40).intervalDays;
      for (const bad of [Infinity, -Infinity, NaN, undefined]) {
        expect(calculateNextReview("good", 40, 5, 40, 6, 40, { stabilityMultiplier: bad }).intervalDays).toBe(base);
      }
      // …but a usable one still scales it, and is bounded at 0.7 and 1.5.
      expect(calculateNextReview("good", 40, 5, 40, 6, 40, { stabilityMultiplier: 1.5 }).intervalDays)
        .toBeGreaterThan(base);
      expect(calculateNextReview("good", 40, 5, 40, 6, 40, { stabilityMultiplier: 100 }).intervalDays)
        .toBe(calculateNextReview("good", 40, 5, 40, 6, 40, { stabilityMultiplier: 1.5 }).intervalDays);
    });
  });

  describe("first exposure in calculateNextReview", () => {
    it("gives Again a one-minute step and Hard a five-minute step, exactly", () => {
      expect(calculateNextReview("again", 0, 5, 0, 0).intervalDays).toBe(1 / 1440);
      expect(calculateNextReview("hard", 0, 5, 0, 0).intervalDays).toBe(5 / 1440);
      expect(calculateNextReview("again", 0, 5, 0, 0).repetitions).toBe(0);
      expect(calculateNextReview("hard", 0, 5, 0, 0).repetitions).toBe(0);
    });

    it("graduates Good and Easy to round(S0 × factor) days, at least 1 and 4", () => {
      expect(calculateNextReview("good", 0, 5, 0, 0)).toMatchObject({ stability: 2.3065, intervalDays: 2, repetitions: 1 });
      expect(calculateNextReview("easy", 0, 5, 0, 0)).toMatchObject({ stability: 8.2956, intervalDays: 8, repetitions: 1 });
      // A long-interval target scales up (round(2.3065 × 13.93) = 32), so
      // multiplying — not dividing, not taking the smaller of the floor and it.
      const long = { desiredRetention: 0.7, stabilityMultiplier: 1.5 };
      expect(calculateNextReview("good", 0, 5, 0, 0, undefined, long).intervalDays).toBe(32);
      expect(calculateNextReview("easy", 0, 5, 0, 0, undefined, long).intervalDays).toBe(116);
      // A short one rounds below the floors, and each rating gets its own.
      const short = { desiredRetention: 0.97, stabilityMultiplier: 0.7 };
      expect(calculateNextReview("good", 0, 5, 0, 0, undefined, short).intervalDays).toBe(1);
      expect(calculateNextReview("easy", 0, 5, 0, 0, undefined, short).intervalDays).toBe(4);
    });

    it("does not treat stability 0 as a memory state, whatever else the row says", () => {
      const fresh = calculateNextReview("good", 0, 5, 0, 0);
      // Repetitions and a real elapsed time, but no stability: still a first exposure.
      expect(calculateNextReview("good", 0, 5, 0, 3, 4)).toMatchObject({
        stability: fresh.stability, difficulty: fresh.difficulty, intervalDays: fresh.intervalDays, repetitions: 1,
      });
      // The SM-2 default row: stability 2.5, never reviewed, no elapsed time.
      expect(calculateNextReview("good", 2.5, 5, 0, 0)).toMatchObject({ stability: fresh.stability, intervalDays: 2 });
    });
  });

  describe("difficulty handed to calculateNextReview", () => {
    it("uses the stored difficulty, not 5, and is the same as nextMemoryState on it", () => {
      const r = calculateNextReview("good", 10, 8, 10, 4, 10);
      const m = nextMemoryState(W, { stability: 10, difficulty: 8 }, "good", 10);
      expect(r.stability).toBeCloseTo(m.stability, 4);
      expect(r.difficulty).toBeCloseTo(m.difficulty, 4);
      const at5 = calculateNextReview("good", 10, 5, 10, 4, 10);
      expect(r.stability).not.toBeCloseTo(at5.stability, 2);
    });
  });

  describe("the answers in order, pinned", () => {
    it("keeps Hard < Good < Easy for every fuzz seed, even when fuzz alone would invert Hard and Good", () => {
      let inverted = 0;
      for (let n = 0; n < 400; n++) {
        const seed = `s${n}`;
        const day = (rating: Rating) => calculateNextReview(rating, 100, 5, 100, 5, 1, { fuzzSeed: seed }).intervalDays;
        const fuzzed = (rating: Rating) =>
          fuzzInterval(Math.max(1, Math.round(nextMemoryState(W, { stability: 100, difficulty: 5 }, rating, 1).stability)), seed);
        if (fuzzed("hard") >= fuzzed("good")) inverted++;
        expect(day("hard"), seed).toBeLessThan(day("good"));
        expect(day("good"), seed).toBeLessThan(day("easy"));
      }
      // The scenario is real: some seeds do put fuzzed Hard at or past fuzzed Good.
      expect(inverted).toBeGreaterThan(0);
    });

    it("puts Easy two days past Good when Hard and Good tie on a card in review", () => {
      // Stability 0.3, a day since the last interval, five minutes since the
      // review: Hard, Good and Easy all round to 1 before ordering.
      const days = (rating: Rating) => calculateNextReview(rating, 0.3, 7, 1, 2, 5 / 1440).intervalDays;
      expect([days("hard"), days("good"), days("easy")]).toEqual([1, 2, 3]);
    });
  });

  describe("getIntervalDisplay boundaries and units", () => {
    // Labels for this app's UI language.
    const L = { lt: "< 1د", m: "د", h: "س", d: "ي", mo: "ش", y: "سنة" };

    it("switches from minutes to hours at exactly one hour", () => {
      expect(getIntervalDisplay(1 / 24)).toBe(`1${L.h}`);
      expect(getIntervalDisplay(1 / 24 - 1 / 1440)).toBe(`59${L.m}`);
    });

    it("shows sub-day intervals in hours", () => {
      expect(getIntervalDisplay(2 / 24)).toBe(`2${L.h}`);
      expect(getIntervalDisplay(0.5)).toBe(`12${L.h}`);
      expect(getIntervalDisplay(23 / 24)).toBe(`23${L.h}`);
      expect(getIntervalDisplay(1)).toBe(`1${L.d}`);
    });

    it("switches from days to months at exactly thirty days", () => {
      expect(getIntervalDisplay(29)).toBe(`29${L.d}`);
      expect(getIntervalDisplay(30)).toBe(`1${L.mo}`);
    });

    it("switches from months to years at exactly 365 days, with one decimal", () => {
      expect(getIntervalDisplay(364)).toBe(`12${L.mo}`);
      expect(getIntervalDisplay(365)).toBe(`1${L.y}`);
      expect(getIntervalDisplay(400)).toBe(`1.1${L.y}`);
      expect(getIntervalDisplay(730)).toBe(`2${L.y}`);
      expect(getIntervalDisplay(1000)).toBe(`2.7${L.y}`);
      expect(getIntervalDisplay(0.5 / 1440)).toBe(L.lt);
    });
  });
});

// Fitted weights: whatever vector a learner's fit or profile hands in, the two
// promises the ledger makes hold. The weights below are in PARAMETER_BOUNDS
// (or merely finite, which is all resolveWeights asks), chosen to break them.
describe("invariants under any weights", () => {
  const withW = (patch: { [index: number]: number | undefined }) => {
    const w = [...FSRS6_DEFAULT_WEIGHTS];
    for (const [i, v] of Object.entries(patch)) if (v !== undefined) w[Number(i)] = v;
    return resolveWeights(w);
  };
  const stabilities = [0.1, 0.11, 0.3, 0.5, 0.9, 1, 2.3, 10, 100];

  it("never raises stability on a same-day Again", () => {
    for (const patch of [{ 17: 0 }, { 17: 0, 19: 0.8 }, { 18: 2, 19: 0.8 }, { 17: -1 }]) {
      const w = withW(patch);
      for (const s of stabilities) {
        for (const elapsed of [0, 0.01, 0.5, 0.99]) {
          const next = nextMemoryState(w, { stability: s, difficulty: 5 }, "again", elapsed);
          expect(next.stability, `s=${s} w=${JSON.stringify(patch)}`).toBeLessThanOrEqual(s);
        }
      }
    }
  });

  it("never raises stability on an Again a day or more later", () => {
    for (const patch of [{ 17: 0 }, { 18: 0 }, { 11: 5, 14: 4, 17: 0 }, { 17: -1, 11: 5 }]) {
      const w = withW(patch);
      for (const s of stabilities) {
        for (const elapsed of [1, 3, 30]) {
          const next = nextMemoryState(w, { stability: s, difficulty: 1 }, "again", elapsed);
          expect(next.stability, `s=${s} w=${JSON.stringify(patch)}`).toBeLessThanOrEqual(s);
        }
      }
    }
  });

  it("schedules a first-exposure Easy at least a day past Good, even when S0(Easy) <= S0(Good)", () => {
    for (const patch of [{ 2: 10, 3: 10 }, { 2: 20, 3: 0.5 }, { 2: 100, 3: 0.001 }, { 2: 3.5, 3: 3.6 }]) {
      const weights = withW(patch);
      for (const seed of [undefined, "a", "b", "card-7"]) {
        for (const desiredRetention of [undefined, 0.7, 0.97]) {
          const opts = { weights, fuzzSeed: seed, desiredRetention };
          const good = calculateNextReview("good", 0, 5, 0, 0, undefined, opts).intervalDays;
          const easy = calculateNextReview("easy", 0, 5, 0, 0, undefined, opts).intervalDays;
          expect(easy, `w=${JSON.stringify(patch)} seed=${seed} r=${desiredRetention}`).toBeGreaterThanOrEqual(good + 1);
        }
      }
    }
  });
});

describe("first Easy, replay changes and uncomputable reviews", () => {
  const W0 = [...FSRS6_DEFAULT_WEIGHTS];
  const patched = (i: number, v: number) => W0.map((w, j) => (j === i ? v : w));

  it("starts a first Easy at least as stable as a first Good", () => {
    const w = [...W0]; w[2] = 20; w[3] = 0.5;
    expect(nextMemoryState(w, null, "easy", 0).stability).toBe(20);
    expect(calculateNextReview("easy", 0, 5, 0, 0, undefined, { weights: w }).stability).toBe(20);
    // Where S0(Easy) is already higher, it is untouched.
    expect(nextMemoryState(W0, null, "easy", 0).stability).toBe(FSRS6_DEFAULT_WEIGHTS[3]);
  });

  it("says which weight sets the guards replay differently", () => {
    expect(replayChangedByGuards(W0)).toBe(false);
    expect(replayChangedByGuards(patched(17, 0))).toBe(true);   // same-day Again rose at S = 0.1
    expect(replayChangedByGuards(patched(17, -1))).toBe(true);  // negative w17·w18 lifted the lapse cap
    expect(replayChangedByGuards(patched(19, -0.5))).toBe(true); // rose at the top of the range instead
    expect(replayChangedByGuards(patched(3, 1))).toBe(true);    // S0(Easy) under S0(Good)
    expect(replayChangedByGuards(patched(3, FSRS6_DEFAULT_WEIGHTS[2]))).toBe(false); // equal: no change
    expect(replayChangedByGuards(patched(18, 0))).toBe(false);  // cap equals S: unchanged by the guards
    // Exactly x1 is not a rise; w17 multiplies (w18 - 2); a negative w17*w18 counts on its own.
    expect(replayChangedByGuards(W0.map((w, j) => (j === 17 || j === 19 ? 0 : w)))).toBe(false);
    expect(replayChangedByGuards(W0.map((w, j) => (j === 17 ? 1 : j === 18 ? 0 : j === 19 ? 0.5 : w)))).toBe(false);
    expect(replayChangedByGuards(W0.map((w, j) => (j === 17 ? 1 : j === 18 ? -1 : w)))).toBe(true);
  });

  it("leaves the memory as it was when the weights drive a formula to NaN", () => {
    const w = [...W0]; w[17] = 1000; w[19] = 1100; // finite, so resolveWeights keeps them
    expect(resolveWeights(w)).toBe(w);
    const sameDay = nextMemoryState(w, { stability: 0.5, difficulty: 5 }, "again", 0.5);
    expect(sameDay.stability).toBe(0.5);
    const w2 = [...W0]; w2[11] = 0; w2[13] = 1000;
    const later = nextMemoryState(w2, { stability: 10, difficulty: 5 }, "again", 3);
    expect(later.stability).toBe(10);
    expect(Number.isFinite(later.difficulty)).toBe(true);
  });
});

describe("a decay too small to schedule with", () => {
  it("is rejected whole, so no interval comes out NaN", () => {
    const w = [...FSRS6_DEFAULT_WEIGHTS]; w[20] = 1e-4;
    expect(resolveWeights(w)).toBe(FSRS6_DEFAULT_WEIGHTS);
    for (const rating of ["good", "easy"] as const) {
      const fresh = calculateNextReview(rating, 0, 5, 0, 0, undefined, { weights: w });
      expect(Number.isFinite(fresh.intervalDays)).toBe(true);
      const later = calculateNextReview(rating, 10, 5, 10, 3, 10, { weights: w, desiredRetention: 0.7 });
      expect(Number.isFinite(later.intervalDays)).toBe(true);
      expect(Number.isNaN(later.nextReviewAt.getTime())).toBe(false);
    }
    // A small decay that still computes is used as given.
    const ok = [...FSRS6_DEFAULT_WEIGHTS]; ok[20] = 0.1;
    expect(resolveWeights(ok)).toBe(ok);
  });
});
