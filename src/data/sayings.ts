import everyday from "./everydayPhrases.json";
import known from "./knownWords.json";

/**
 * Two lists only an app for Arabic speakers would have.
 *
 * `EVERYDAY_PHRASES`: what people say every day in Arabic, and what an English
 * speaker says at the same moment. Not translations: most have none, and where
 * English says nothing the entry says that.
 *
 * `KNOWN_WORDS`: English words already used in Arabic, with what changes when
 * they are said in English. Someone who thinks they know nothing finds out
 * otherwise in a minute.
 *
 * The content is JSON because it is lesson content, not interface text, and is
 * never translated. No native speaker has read either list yet.
 */
export interface Saying {
  ar: string;
  en: string;
  /** When it fits, or what to change. Simple Arabic. */
  note?: string;
  /** English has no phrase of its own for the moment. */
  noMatch?: boolean;
}

export interface SayingGroup {
  id: string;
  title: string;
  /** The title in English, drawn beside it. */
  word: string;
  items: Saying[];
}

export const EVERYDAY_PHRASES: SayingGroup[] = everyday;
export const KNOWN_WORDS: SayingGroup[] = known;

export const countSayings = (groups: readonly SayingGroup[]): number => groups.reduce((n, g) => n + g.items.length, 0);
