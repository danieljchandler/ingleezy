/**
 * Mark a dictation word by word.
 *
 * Right or wrong for the whole sentence hides what the ear missed, so each word
 * of the sentence is marked. Capitals and punctuation cannot be heard and do
 * not count; spelling does.
 */
import { englishWords } from "../../supabase/functions/_shared/englishMatch";

export interface MarkedWord {
  /** As written in the sentence, punctuation included. */
  word: string;
  right: boolean;
}

export interface MarkedDictation {
  correct: boolean;
  words: MarkedWord[];
  /** Words the learner wrote that the sentence does not have, in order. */
  extra: string[];
}

export function markDictation(sentence: string, typed: string): MarkedDictation {
  // A token such as "—" is no word at all; it is shown and never marked wrong.
  const tokens = sentence.trim().split(/\s+/).filter(Boolean).map((word) => ({ word, key: englishWords(word).join(" ") }));
  const wanted = tokens.filter((t) => t.key);
  const given = englishWords(typed);

  // Longest common run in order, so one missed word does not turn the rest wrong.
  const best = Array.from({ length: wanted.length + 1 }, () => new Array<number>(given.length + 1).fill(0));
  for (let i = wanted.length - 1; i >= 0; i--) {
    for (let j = given.length - 1; j >= 0; j--) {
      best[i][j] = wanted[i].key === given[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    }
  }
  const heard = new Set<(typeof wanted)[number]>();
  const extra: string[] = [];
  let i = 0;
  let j = 0;
  while (j < given.length) {
    if (i < wanted.length && wanted[i].key === given[j] && best[i][j] === best[i + 1][j + 1] + 1) {
      heard.add(wanted[i]);
      i++;
      j++;
    } else if (i < wanted.length && best[i + 1][j] >= best[i][j + 1]) {
      i++;
    } else {
      extra.push(given[j]);
      j++;
    }
  }
  const words = tokens.map((t) => ({ word: t.word, right: !t.key || heard.has(t) }));
  return { words, extra, correct: given.length > 0 && extra.length === 0 && words.every((w) => w.right) };
}
