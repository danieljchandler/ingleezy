import { describe, expect, it } from "vitest";
import {
  buildWordSearch, buildWorksheet, gapIn, MAX_WORKSHEET_WORDS, pickForWorksheet, seeded, usableWords, type WorksheetWord,
} from "./worksheet";

const word = (english: string, arabic: string, sentence?: string): WorksheetWord => ({
  word_english: english, word_arabic: arabic, sentence_english: sentence ?? null,
});

const WORDS = [
  word("cheap", "رخيص", "We found a cheap restaurant."),
  word("traffic", "زحمة", "The traffic was terrible today."),
  word("kitchen", "مطبخ", "She is in the kitchen now."),
  word("borrow", "يستعير", "Can I borrow your pen?"),
  word("ticket", "تذكرة", "I lost my ticket at the station."),
  word("figure out", "يفهم", "I need to figure out the plan."),
  word("window", "شباك"),
  word("bridge", "جسر"),
  word("early", "بدري"),
  word("heavy", "ثقيل"),
  word("neighbor", "جار"),
  word("spoon", "ملعقة"),
];

describe("usableWords", () => {
  it("keeps one word per meaning, and only English with a meaning", () => {
    const kept = usableWords([
      word("big", "كبير"), word("Big", "ضخم"), word("large", "كبير"), word("شكرا", "thanks"), word("empty", " "),
    ]);
    expect(kept.map((w) => w.word_english)).toEqual(["big"]);
  });
});

describe("gapIn", () => {
  it("takes the word out of its own sentence, whatever its case", () => {
    expect(gapIn(word("traffic", "زحمة", "Traffic is bad today."))).toEqual({ before: "", answer: "Traffic", after: " is bad today." });
    expect(gapIn(word("figure out", "يفهم", "I need to figure out the plan."))?.answer).toBe("figure out");
  });

  it("makes no gap it cannot ask fairly", () => {
    // Part of a longer word, said twice, and a "sentence" that is only the word.
    expect(gapIn(word("car", "سيارة", "The carpet is red and blue."))).toBeNull();
    expect(gapIn(word("go", "يذهب", "Go now or go later."))).toBeNull();
    expect(gapIn(word("cheap", "رخيص", "cheap"))).toBeNull();
    expect(gapIn(word("cheap", "رخيص"))).toBeNull();
  });
});

describe("buildWordSearch", () => {
  it("hides each word where it says it did", () => {
    for (let seed = 0; seed < 25; seed++) {
      const search = buildWordSearch(WORDS, seeded(seed))!;
      expect(search.grid.every((row) => row.length === search.grid.length)).toBe(true);
      for (const { english, cells } of search.hidden) {
        expect(cells.map(([r, c]) => search.grid[r][c]).join("")).toBe(english.toUpperCase());
      }
      expect(search.hidden.map((h) => h.english)).not.toContain("figure out");
    }
  });

  it("does not hide a word inside another, or bother with one or two", () => {
    const four = [word("carpet", "سجادة"), word("car", "سيارة"), word("window", "شباك"), word("spoon", "ملعقة")];
    expect(buildWordSearch(four, seeded(1))!.hidden.map((h) => h.english).sort()).toEqual(["carpet", "spoon", "window"]);
    expect(buildWordSearch(WORDS.slice(0, 2), seeded(1))).toBeNull();
  });
});

describe("buildWorksheet", () => {
  it("is the same sheet for the same words and seed", () => {
    expect(buildWorksheet(WORDS, 5)).toEqual(buildWorksheet(WORDS, 5));
    expect(buildWorksheet(WORDS, 5)).not.toEqual(buildWorksheet(WORDS, 6));
  });

  it("never prints the English of a word it asks for by meaning", () => {
    for (let seed = 0; seed < 40; seed++) {
      const sheet = buildWorksheet(WORDS, seed)!;
      expect(sheet.translate.length).toBeGreaterThanOrEqual(3);
      const printed = [
        ...sheet.match.words.map((w) => w.word_english),
        ...sheet.trace,
        ...(sheet.gaps ? [...sheet.gaps.bank, ...sheet.gaps.items.map((g) => g.before + g.after)] : []),
        ...(sheet.search?.hidden.map((h) => h.english) ?? []),
      ].join(" | ").toLowerCase();
      for (const { word_english } of sheet.translate) expect(printed).not.toContain(word_english);
    }
  });

  it("mixes the meanings, and fills the bank with exactly the missing words", () => {
    for (let seed = 0; seed < 40; seed++) {
      const { match, gaps } = buildWorksheet(WORDS, seed)!;
      expect([...match.order].sort((a, b) => a - b)).toEqual(match.words.map((_, i) => i));
      expect(match.order).not.toEqual(match.words.map((_, i) => i));
      if (gaps) expect([...gaps.bank].sort()).toEqual(gaps.items.map((g) => g.answer.toLowerCase()).sort());
    }
  });

  it("leaves out what the words cannot give, and is nothing at all below four", () => {
    const bare = buildWorksheet(WORDS.slice(6, 11), 1)!;
    expect(bare.gaps).toBeNull();
    expect(bare.translate).toEqual([]);
    expect(buildWorksheet(WORDS.slice(0, 3), 1)).toBeNull();
  });
});

describe("pickForWorksheet", () => {
  const saved = Array.from({ length: 30 }, (_, i) => ({
    ...word(`word${String.fromCharCode(97 + i)}x`, `معنى ${i}`),
    created_at: new Date(2026, 0, i + 1).toISOString(),
    next_review_at: new Date(2026, 1, 1).toISOString(),
    difficulty: 5,
    lapses: i === 3 ? 4 : 0,
  }));

  it("puts what keeps slipping first, or the newest", () => {
    expect(pickForWorksheet(saved, "hard")[0]).toBe(saved[3]);
    expect(pickForWorksheet(saved, "recent")[0]).toBe(saved[29]);
  });

  it("moves to other words for another sheet, then comes round again", () => {
    const first = pickForWorksheet(saved, "recent", 0);
    const second = pickForWorksheet(saved, "recent", 1);
    expect(first).toHaveLength(MAX_WORKSHEET_WORDS);
    expect(second.some((w) => first.includes(w))).toBe(false);
    expect(pickForWorksheet(saved, "recent", 2)).toEqual(first);
  });
});
