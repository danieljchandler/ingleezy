import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  containsEnglishPhrase,
  englishWords,
  normalizeEnglish,
  sameEnglishWord,
  stemEnglish,
} from "../_shared/englishMatch.ts";

/**
 * englishMatch — Ingleezy's stand-in for Hikaya's arabicMatch. The debrief and
 * the recap use it to tell which transcript line a saved or tapped English
 * word came from, to keep a key phrase only when the video really said it, and
 * to group slips. Each case below is one a learner would hit.
 */

Deno.test("normalizeEnglish drops case, punctuation and curly apostrophes, keeping in-word ones", () => {
  assertEquals(normalizeEnglish("  I’m SO tired!!  "), "i'm so tired");
  assertEquals(normalizeEnglish("Why? What happened?"), "why what happened");
  assertEquals(normalizeEnglish("well-known, \"right\"."), "well-known right");
  assertEquals(normalizeEnglish("'quoted'"), "quoted");
  assertEquals(normalizeEnglish(null), "");
});

Deno.test("stemEnglish strips the regular endings and nothing more", () => {
  for (const [a, b] of [
    ["rests", "rest"],
    ["rested", "rest"],
    ["resting", "rest"],
    ["makes", "make"],
    ["making", "make"],
    ["stopped", "stop"],
    ["running", "run"],
    ["studies", "study"],
    ["studied", "study"],
    ["watches", "watch"],
    ["tired", "tire"],
    ["calling", "call"],
    ["seeing", "see"],
  ]) {
    assertEquals(stemEnglish(a), stemEnglish(b), `${a} / ${b}`);
  }
  // Words that merely end in the letters are left alone.
  assertEquals(stemEnglish("bus"), "bus");
  assertEquals(stemEnglish("this"), "this");
  assertEquals(stemEnglish("glass"), "glass");
  assertEquals(stemEnglish("thing"), "thing");
});

Deno.test("a silent e is restored, not dropped, so short words stay apart", () => {
  for (const [a, b] of [["hat", "hate"], ["hop", "hope"], ["not", "note"], ["rid", "ride"], ["tap", "tape"], ["mad", "made"]]) {
    assert(!sameEnglishWord(a, b), `${a} / ${b}`);
  }
  for (const [a, b] of [["hoping", "hope"], ["hopping", "hop"], ["liked", "like"], ["hated", "hate"]]) {
    assert(sameEnglishWord(a, b), `${a} / ${b}`);
  }
  assert(!sameEnglishWord("hoping", "hop"));
  assertEquals(stemEnglish("visited"), "visit");
  assertEquals(stemEnglish("opened"), "open");
  assertEquals(stemEnglish("eating"), "eat");
  assertEquals(stemEnglish("rained"), "rain");
});

Deno.test("sameEnglishWord tolerates case, punctuation and light inflection, not different words", () => {
  assert(sameEnglishWord("Tired", "tired."));
  assert(sameEnglishWord("rests", "rest"));
  assert(!sameEnglishWord("rest", "interest"));
  assert(!sameEnglishWord("went", "go"), "irregular forms stay distinct");
  assert(!sameEnglishWord("", "rest"));
});

Deno.test("containsEnglishPhrase matches whole words in order", () => {
  assert(containsEnglishPhrase("Go and rest, man.", "rest"));
  assert(containsEnglishPhrase("She rests every day", "rest"));
  assert(containsEnglishPhrase("I didn't sleep well last night.", "Last night"));
  assert(!containsEnglishPhrase("What an interest!", "rest"));
  assert(!containsEnglishPhrase("night last", "last night"));
  assertEquals(englishWords("  Hello,  World "), ["hello", "world"]);
});
