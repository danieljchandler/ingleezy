/**
 * Columns the migrations create that `src/integrations/supabase/types.ts` does
 * not list.
 *
 * The generated types are stale. Found by replaying all 137 migrations against
 * a real Postgres and diffing the result against the file — 24 columns exist in
 * the database and are missing from the types.
 *
 * That matters beyond the test suite: TypeScript does not know these columns
 * exist, so any code touching one needs a cast, which is part of why the repo
 * carries several hundred `no-explicit-any` errors. `word_reviews.difficulty`
 * is the clearest case — FSRS stores a card's difficulty there and every
 * curriculum rating writes it, with the write typed as `never`.
 *
 * The fix is to regenerate the types, which needs Supabase access. Until then
 * the emulator has to accept these or it would reject writes the real database
 * accepts. Each entry names the migration that creates it, and
 * `src/test/typesDrift.test.ts` checks that claim — so this cannot quietly
 * become a place to excuse a genuine typo.
 */

export interface DriftedColumn {
  table: string;
  column: string;
  /** The migration file that creates it, without the `.sql`. */
  migration: string;
}

export const COLUMNS_MISSING_FROM_TYPES: DriftedColumn[] = [
  // Empty since 2026-11-30, when the types were regenerated from Ingleezy's own
  // project (rawkvbehwsigjbjdqrhj) and picked up all 41 columns tracked here.
  // Add an entry only for a column a migration creates that a future
  // regeneration has not caught up with yet.
];

/** Extra columns for a table, as a set. */
export function extraColumnsFor(table: string): string[] {
  return COLUMNS_MISSING_FROM_TYPES.filter((entry) => entry.table === table).map(
    (entry) => entry.column,
  );
}
