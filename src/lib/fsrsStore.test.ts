import { describe, expect, it } from "vitest";
import { FIT_MODEL_REVISION, REPLAY_CHANGED_AFTER, storedFit, weightsFromStore } from "./fsrsStore";
import { FSRS6_DEFAULT_WEIGHTS } from "./spacedRepetition";

describe("stored fits and their model revision", () => {
  const stock = [...FSRS6_DEFAULT_WEIGHTS];
  const stale = stock.map((w, i) => (i === 17 ? 0 : w)); // same-day Again used to raise S
  const easyUnderGood = stock.map((w, i) => (i === 3 ? 1 : w)); // S0(Easy) < S0(Good)

  it("stores a new fit with the current revision, and reads it back", () => {
    expect(FIT_MODEL_REVISION).toBe(2);
    expect(storedFit(stale)).toEqual({ revision: FIT_MODEL_REVISION, weights: stale });
    expect(weightsFromStore(storedFit(stale))).toEqual(stale);
  });

  it("has a replay-change check for every revision it can retire", () => {
    for (let r = 1; r < FIT_MODEL_REVISION; r++) expect(typeof REPLAY_CHANGED_AFTER[r], `revision ${r}`).toBe("function");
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
    expect(weightsFromStore({ revision: 1, weights: easyUnderGood })).toBeNull();
  });

  it("reads nothing it cannot vouch for", () => {
    for (const raw of [null, undefined, 7, "x", {}, { weights: stock }, { revision: 3, weights: stock },
      { revision: 1.5, weights: stock }, { revision: 0, weights: stock }, { revision: "2", weights: stock },
      { revision: [2], weights: stock }, [1, 2, 3], { revision: 2, weights: [1, 2] },
      { revision: 2, weights: stock.map((w, i) => (i === 4 ? "seven" : w)) },
      { revision: 2, weights: stock.map((w, i) => (i === 20 ? 1e-4 : w)) }]) {
      expect(weightsFromStore(raw), JSON.stringify(raw)).toBeNull();
    }
  });
});
