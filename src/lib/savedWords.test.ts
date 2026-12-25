import { describe, expect, it } from "vitest";
import {
  hasLatinLetters, hasState, isDue, matchesSearch, momentPath, nextReviewLabel, parseTags, sortSaved, type ScheduledCard,
} from "./savedWords";

/** What My Words asks of a saved card. Wrong answers here hide words the learner saved. */

const NOW = new Date("2026-03-10T12:00:00Z").getTime();
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();

const card = (over: Partial<ScheduledCard> = {}): ScheduledCard => ({
  next_review_at: at(48),
  repetitions: 2,
  lapses: 0,
  is_leech: false,
  interval_days: 5,
  difficulty: 5,
  created_at: at(-100),
  word_english: "coffee",
  production_next_review_at: null,
  ...over,
});

describe("the state of a card", () => {
  it("is due from the moment its time comes", () => {
    expect(isDue(card({ next_review_at: at(0) }), NOW)).toBe(true);
    expect(isDue(card({ next_review_at: at(1) }), NOW)).toBe(false);
  });

  it("is due when only its say-it card is", () => {
    expect(isDue(card({ production_next_review_at: at(-1) }), NOW)).toBe(true);
    expect(isDue(card({ production_next_review_at: at(1) }), NOW)).toBe(false);
  });

  it("is new until it has been reviewed once", () => {
    expect(hasState(card({ repetitions: 0 }), "new", NOW)).toBe(true);
    expect(hasState(card({ repetitions: 1 }), "new", NOW)).toBe(false);
  });

  it("is hard as a leech or after three lapses", () => {
    expect(hasState(card({ is_leech: true }), "hard", NOW)).toBe(true);
    expect(hasState(card({ lapses: 3 }), "hard", NOW)).toBe(true);
    expect(hasState(card({ lapses: 2 }), "hard", NOW)).toBe(false);
    expect(hasState(card({ lapses: undefined, is_leech: undefined }), "hard", NOW)).toBe(false);
  });

  it("is known from a three week interval", () => {
    expect(hasState(card({ interval_days: 21 }), "known", NOW)).toBe(true);
    expect(hasState(card({ interval_days: 20 }), "known", NOW)).toBe(false);
  });
});

describe("sorting", () => {
  const cards = [
    card({ word_english: "banana", created_at: at(-3), next_review_at: at(5), lapses: 1, difficulty: 9 }),
    card({ word_english: "Apple", created_at: at(-2), next_review_at: at(9), lapses: 4 }),
    card({ word_english: "cherry", created_at: at(-1), next_review_at: at(1), lapses: 1, difficulty: 2 }),
  ];
  const order = (sort: Parameters<typeof sortSaved>[1]) => sortSaved(cards, sort).map((c) => c.word_english);

  it.each([
    ["newest", ["cherry", "Apple", "banana"]],
    ["alphabet", ["Apple", "banana", "cherry"]],
    ["due", ["cherry", "banana", "Apple"]],
    ["hardest", ["Apple", "banana", "cherry"]],
  ] as const)("by %s", (sort, expected) => {
    expect(order(sort)).toEqual(expected);
  });

  it("leaves the list it was given alone", () => {
    sortSaved(cards, "newest");
    expect(cards[0].word_english).toBe("banana");
  });
});

describe("searching", () => {
  it("matches any part of any text, whatever the case", () => {
    expect(matchesSearch("FFe", ["coffee", "قهوة"])).toBe(true);
    expect(matchesSearch("tea", ["coffee", "قهوة", null, undefined])).toBe(false);
  });

  it("finds a vowelled word typed without its marks", () => {
    expect(matchesSearch("قهوه", ["coffee", "قَهْوَة"])).toBe(true);
    expect(matchesSearch("اكل", ["food", "أكل"])).toBe(true);
  });

  it("matches everything when nothing is typed", () => {
    expect(matchesSearch("  ", ["coffee"])).toBe(true);
  });
});

describe("typed fields", () => {
  it("reads tags across either comma, without a hash or repeats", () => {
    expect(parseTags("سفر، food, #food ,, # work")).toEqual(["سفر", "food", "work"]);
    expect(parseTags("  ")).toEqual([]);
  });

  it("knows English text from Arabic", () => {
    expect(hasLatinLetters("look up!")).toBe(true);
    expect(hasLatinLetters("قهوة 3")).toBe(false);
  });
});

describe("when a card comes back", () => {
  it.each([
    [-1, "مستحقة للمراجعة الآن"],
    [3, "المراجعة القادمة خلال يوم"],
    [24, "المراجعة القادمة بعد يوم واحد"],
    [48, "المراجعة القادمة بعد يومين"],
    [24 * 5, "المراجعة القادمة بعد 5 أيام"],
  ])("in %i hours reads %s", (hours, label) => {
    expect(nextReviewLabel(card({ next_review_at: at(hours) }), NOW)).toBe(label);
  });

  it("goes by whichever side of the card is first", () => {
    expect(nextReviewLabel(card({ next_review_at: at(240), production_next_review_at: at(48) }), NOW)).toBe(
      "المراجعة القادمة بعد يومين",
    );
  });
});

describe("the moment link", () => {
  it("opens the clip at the second the line starts", () => {
    expect(momentPath("clip-1", 12_900)).toBe("/discover/clip-1?t=12");
    expect(momentPath("clip-1", null)).toBe("/discover/clip-1");
    expect(momentPath("clip-1", 0)).toBe("/discover/clip-1");
  });
});
