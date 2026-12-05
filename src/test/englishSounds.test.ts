import { describe, expect, it } from "vitest";
import {
  CHECKPOINT_INDICES,
  ENGLISH_SOUNDS,
  SOUNDS_BY_CODE,
} from "@/data/englishSounds";

describe("ENGLISH_SOUNDS", () => {
  it("contains 30 stops with contiguous order_index and unique codes", () => {
    expect(ENGLISH_SOUNDS).toHaveLength(30);
    expect(ENGLISH_SOUNDS.map((s) => s.order_index)).toEqual(
      Array.from({ length: 30 }, (_, i) => i),
    );
    expect(new Set(ENGLISH_SOUNDS.map((s) => s.code)).size).toBe(30);
    expect(CHECKPOINT_INDICES).toEqual([6, 13, 20, 29]);
    expect(CHECKPOINT_INDICES.at(-1)).toBe(ENGLISH_SOUNDS.length - 1);
  });

  it("includes a schwa (/ə/) stop with Arabic mouth and interference notes", () => {
    const schwa = SOUNDS_BY_CODE.schwa;
    expect(schwa).toBeDefined();
    expect(schwa.ipa).toBe("/ə/");
    expect(schwa.mouth_ar.trim().length).toBeGreaterThan(0);
    expect(schwa.interference_ar.trim().length).toBeGreaterThan(0);
    expect(schwa.examples.length).toBeGreaterThan(0);
    expect(schwa.spotWords.some((w) => w.hasSound)).toBe(true);
    expect(schwa.minimalPairs.length).toBeGreaterThan(0);
  });

  it("includes a word stress stop with Arabic rhythm and interference notes", () => {
    const stress = SOUNDS_BY_CODE.word_stress;
    expect(stress).toBeDefined();
    expect(stress.mouth_ar.trim().length).toBeGreaterThan(0);
    expect(stress.interference_ar.trim().length).toBeGreaterThan(0);
    expect(stress.examples.length).toBeGreaterThan(0);
    expect(stress.spotWords.some((w) => w.hasSound)).toBe(true);
    expect(stress.minimalPairs.length).toBeGreaterThan(0);
  });
});
