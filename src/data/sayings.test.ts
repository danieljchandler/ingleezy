import { describe, expect, it } from "vitest";
import { countSayings, EVERYDAY_PHRASES, KNOWN_WORDS } from "./sayings";

describe.each([
  ["everyday phrases", EVERYDAY_PHRASES],
  ["known words", KNOWN_WORDS],
])("%s", (_name, groups) => {
  const items = groups.flatMap((g) => g.items);

  it("lists each Arabic once, with English beside it", () => {
    expect(new Set(items.map((i) => i.ar)).size).toBe(countSayings(groups));
    expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length);
    for (const { ar, en } of items) {
      expect(ar).toMatch(/^[\u0600-\u06FF\s،]+$/);
      expect(en).toMatch(/[A-Za-z]/);
      expect(en).not.toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("uses no long dashes", () => {
    expect(JSON.stringify(groups)).not.toMatch(/[\u2013\u2014]/);
  });
});

it("explains every phrase English has no match for", () => {
  for (const item of EVERYDAY_PHRASES.flatMap((g) => g.items)) expect(item.note, item.ar).toBeTruthy();
});
