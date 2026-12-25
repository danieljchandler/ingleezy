import type { Dialect } from "@/config";

/**
 * Lessons and words of the English course belong to every dialect: the English
 * is the same, and only what a word is called in Arabic differs. Their
 * `dialect_module` is this value rather than one of the three.
 */
export const SHARED_MODULE = "All";

/** The `dialect_module` values a learner of this dialect studies from. */
export const modulesFor = (dialect: string): string[] => [dialect, SHARED_MODULE];

export const isSharedWord = (row: { dialect_module?: string | null }): boolean => row.dialect_module === SHARED_MODULE;

interface Glossed {
  word_arabic: string;
  glosses?: unknown;
}

/** What this dialect calls the word, or the simple Arabic when it has no form of its own. */
export function glossFor(row: Glossed, dialect: Dialect | string): string {
  const { glosses } = row;
  if (glosses && typeof glosses === "object" && !Array.isArray(glosses)) {
    const own = (glosses as Record<string, unknown>)[dialect];
    if (typeof own === "string" && own.trim()) return own.trim();
  }
  return row.word_arabic;
}

/** The row as this learner reads it: their Arabic, under their dialect. */
export function forDialect<T extends Glossed & { dialect_module?: string | null }>(row: T, dialect: Dialect | string): T {
  const word_arabic = glossFor(row, dialect);
  return isSharedWord(row) ? { ...row, word_arabic, dialect_module: dialect } : { ...row, word_arabic };
}
