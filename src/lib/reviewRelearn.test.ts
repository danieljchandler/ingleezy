import { describe, expect, it } from "vitest";
import { nextRelearn, pushRelearn, RELEARN_GAP, withoutServed, type RelearnEntry } from "./reviewRelearn";

describe("reviewRelearn", () => {
  it("queues a failed card RELEARN_GAP cards ahead and serves it when due or main is exhausted", () => {
    const q1 = pushRelearn<string>([], "word-1", 1);
    expect(q1).toEqual([{ card: "word-1", dueAtCount: 1 + RELEARN_GAP }]);
    expect(nextRelearn(q1, 2, false)).toBeNull();
    expect(nextRelearn(q1, 1 + RELEARN_GAP, false)?.card).toBe("word-1");
    expect(nextRelearn(q1, 2, true)?.card).toBe("word-1");
  });

  it("drops cards already served in a rebuilt list without mutating unchanged queues", () => {
    const queue: RelearnEntry<{ id: string }>[] = [
      { card: { id: "a" }, dueAtCount: 8 },
      { card: { id: "b" }, dueAtCount: 9 },
    ];
    expect(withoutServed(queue, [{ id: "c" }], (x, y) => x.id === y.id)).toBe(queue);
    expect(withoutServed(queue, [{ id: "a" }], (x, y) => x.id === y.id)).toEqual([
      { card: { id: "b" }, dueAtCount: 9 },
    ]);
  });
});
