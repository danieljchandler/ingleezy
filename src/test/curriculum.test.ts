import { describe, expect, it } from "vitest";
import { buildSeed, idFor, loadCurriculum, newestSeed, wordKey } from "../../scripts/curriculum/build-seed.mjs";
import { GAP_CODES, parseLessonContent, sentenceTiles, unitSchema } from "@/lib/lessonContent";
import wordLevels from "../../curriculum/english/word-levels.json";

/**
 * The authored English lessons in curriculum/english/.
 *
 * These catch what a reader skims past: an answer index off the end, a headword
 * the dialogue never uses, a lesson file changed without a new seed. They say
 * nothing about whether the Arabic sounds right. Only a person can.
 */

const course = loadCurriculum();
const units = course.units.map((unit) => ({ unit, name: `${unit.key} ${unit.title}` }));

const plain = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

describe("the course", () => {
  it("is three stages of ten lessons, numbered and keyed without a gap", () => {
    expect(course.stages.map((s) => [s.stage, s.cefr])).toEqual([[1, "A1"], [2, "A2"], [3, "B1"]]);
    const expected = ["a1", "a2", "b1"].flatMap((level) =>
      Array.from({ length: 10 }, (_, i) => `en-${level}-${String(i + 1).padStart(2, "0")}`),
    );
    expect(course.units.map((u) => u.key)).toEqual(expected);
    for (const u of course.units) expect(u.key).toBe(`en-${["a1", "a2", "b1"][u.stage - 1]}-${String(u.number).padStart(2, "0")}`);
  });

  it("teaches each word once", () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const { unit } of units) {
      for (const word of unit.words) {
        const key = plain(word.en);
        if (seen.has(key)) twice.push(`${word.en}: ${seen.get(key)} and ${unit.key}`);
        seen.set(key, unit.key);
      }
    }
    expect(twice).toEqual([]);
  });

  it("practises every gap Arabic leaves in a learner's English", () => {
    const covered = new Set(course.units.flatMap((u) => u.gaps));
    expect(GAP_CODES.filter((code) => !covered.has(code))).toEqual([]);
  });

  it("puts right answers in every position, so guessing one place never pays", () => {
    const at = [0, 0, 0];
    for (const u of course.units) {
      for (const q of u.dialogue.questions) at[q.answer] += 1;
      for (const p of u.grammar.practice) if (p.type === "choice" && p.options.length === 3) at[p.answer] += 1;
    }
    const total = at[0] + at[1] + at[2];
    for (const n of at) expect(n / total).toBeGreaterThan(0.2);
  });

  it("keeps single words near the level of their stage", () => {
    // Levels are the averages in the cefrpy package (MIT). They run
    // high for concrete nouns, so one level up is allowed and the rest is listed:
    // each is a thing you cannot do the situation without.
    const NEEDED = [
      // A1: the house, the clinic, the delivery at the door
      "allergy", "delivery", "doorbell", "inside", "label", "outside", "package", "pain", "pharmacy", "prescription", "upstairs",
      // A2: renting, food, the shop, the internet at home
      "attached", "cable", "cough", "deposit", "homemade", "nuts", "router", "tag",
      // B1
      "technician",
    ];
    const order = ["A1", "A2", "B1", "B2", "C1", "C2"];
    const levels = wordLevels as Record<string, string | null>;
    const missing: string[] = [];
    const high: string[] = [];
    for (const { unit } of units) {
      for (const { en } of unit.words) {
        const word = en.toLowerCase();
        if (!/^[a-z-]+$/.test(word)) continue;
        if (!(word in levels)) missing.push(word);
        const level = levels[word];
        if (level && order.indexOf(level) > unit.stage) high.push(word);
      }
    }
    expect(missing, "add these to curriculum/english/word-levels.json").toEqual([]);
    expect(high.filter((w) => !NEEDED.includes(w))).toEqual([]);
  });
});

it("explains the whole first stage in all three dialects", () => {
  for (const unit of course.units.filter((u) => u.stage === 1)) {
    expect(Object.keys(unit.dialects ?? {}).sort(), unit.key).toEqual(["Egyptian", "Gulf", "Yemeni"]);
  }
});

describe.each(units)("$name", ({ unit }) => {
  it("fits the format the player reads", () => {
    const parsed = unitSchema.safeParse(unit);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });

  it("points every line at a speaker and every answer at an option", () => {
    for (const line of unit.dialogue.lines) expect(unit.dialogue.speakers[line.s]).toBeDefined();
    for (const q of unit.dialogue.questions) {
      expect(q.options[q.answer]).toBeDefined();
      expect(new Set(q.options).size).toBe(q.options.length);
    }
    for (const p of unit.grammar.practice) {
      if (p.type !== "choice") continue;
      expect(p.options[p.answer], p.prompt).toBeDefined();
      expect(new Set(p.options).size, p.prompt).toBe(p.options.length);
      expect(p.prompt.split("___").length, p.prompt).toBeLessThanOrEqual(2);
    }
  });

  it("asks for sentences short enough to build by hand", () => {
    for (const p of unit.grammar.practice) {
      if (p.type !== "order") continue;
      const tiles = sentenceTiles(p.answer).length;
      expect(tiles, p.answer).toBeGreaterThanOrEqual(3);
      expect(tiles, p.answer).toBeLessThanOrEqual(8);
    }
  });

  it("uses most of its words in the conversation", () => {
    const said = ` ${plain(unit.dialogue.lines.map((l) => l.en).join(" "))}`;
    const used = unit.words.filter((w) => said.includes(` ${plain(w.en)}`));
    expect(used.length, unit.words.filter((w) => !used.includes(w)).map((w) => w.en).join(", ")).toBeGreaterThanOrEqual(7);
  });

  it("says the same thing in every dialect it is explained in", () => {
    for (const own of Object.values(unit.dialects ?? {})) {
      expect(own.grammar).toHaveLength(unit.grammar.explain.length);
      // The English inside an explanation is the lesson: only the Arabic round it changes.
      const english = (s: string) => (s.match(/[A-Za-z][A-Za-z' ]*[A-Za-z]/g) ?? []).sort();
      expect(own.grammar.map(english)).toEqual(unit.grammar.explain.map(english));
      expect(english(own.sound)).toEqual(english(unit.sound.explain));
    }
  });

  it("has no dash that reads as machine-written", () => {
    expect(JSON.stringify(unit)).not.toMatch(/[–—]/);
  });
});

describe("the seed", () => {
  it("matches the lesson files", () => {
    expect(newestSeed()?.sql === buildSeed(course), "run: node scripts/curriculum/build-seed.mjs").toBe(true);
  });

  it("gives ids that follow the key and nothing else", () => {
    // Progress and review cards hang from these. Changing the rule orphans them.
    expect(idFor("en-a1-01")).toBe(idFor("en-a1-01"));
    expect(idFor("en-a1-01")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(wordKey("en-a1-01", "What's your name?")).toBe("en-a1-01/what-s-your-name");
    const ids = course.units.flatMap((u) => [idFor(u.key), ...u.words.map((w) => idFor(wordKey(u.key, w.en)))]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never marks a lesson as read by a person, nor undoes it when one has", () => {
    const sql = newestSeed()!.sql;
    expect(sql).not.toContain("'reviewed'");
    expect(sql).not.toMatch(/review_status = /);
  });

  it("stores content the player accepts", () => {
    const { key: _k, stage: _s, number: _n, title: _t, titleAr: _ta, minutes: _m, gaps: _g, words: _w, ...content } = course.units[0];
    expect(parseLessonContent(content)).not.toBeNull();
    expect(parseLessonContent({ ...content, dialogue: null })).toBeNull();
    expect(parseLessonContent(null)).toBeNull();
  });
});
