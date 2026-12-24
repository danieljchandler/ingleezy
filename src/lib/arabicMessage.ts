/** The error's own words when a learner can read them, otherwise `fallback`: services answer in English. */
export function arabicMessage(err: unknown, fallback: string): string {
  const message = typeof err === "string" ? err : err instanceof Error ? err.message : "";
  return /[\u0621-\u064A]/.test(message) ? message : fallback;
}
