import { describe, expect, it } from "vitest";
import { undoRatingInSession } from "./reviewSessionUndo";
import type { RelearnEntry } from "./reviewRelearn";

interface Card {
  id: string;
  dir: "recognition" | "production";
}

const same = (a: Card, b: Card) => a.id === b.id && a.dir === b.dir;

describe("reviewSessionUndo", () => {
  it("restores a list card back at its index and drops its pushed relearn entry", () => {
    const card: Card = { id: "1", dir: "recognition" };
    const pushed: RelearnEntry<Card> = { card, dueAtCount: 8 };
    const next = undoRatingInSession(
      {
        list: [card, { id: "2", dir: "recognition" }],
        index: 1,
        relearn: [pushed],
        mainDone: false,
      },
      { card, fromRelearn: null, pushed, mainDoneBefore: false },
      same,
    );
    expect(next.index).toBe(0);
    expect(next.relearn).toEqual([]);
    expect(next.list[0]).toEqual(card);
  });

  it("restores a relearn card to the head of the relearn queue without moving list index", () => {
    const card: Card = { id: "1", dir: "recognition" };
    const fromRelearn: RelearnEntry<Card> = { card, dueAtCount: 2 };
    const next = undoRatingInSession(
      {
        list: [{ id: "2", dir: "recognition" }],
        index: 1,
        relearn: [],
        mainDone: false,
      },
      { card, fromRelearn, pushed: null, mainDoneBefore: true },
      same,
    );
    expect(next.index).toBe(1);
    expect(next.mainDone).toBe(true);
    expect(next.relearn).toEqual([fromRelearn]);
  });
});
