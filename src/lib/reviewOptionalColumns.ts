/**
 * Columns a write sends when the project has them, and leaves off when it
 * does not (e.g. a migration merged through GitHub not yet applied to live DB).
 */
export interface OptionalColumns {
  available(nowMs?: number): boolean;
  markMissing(nowMs?: number): void;
  strip(write: Record<string, unknown>): Record<string, unknown>;
  isMissing(error: { code?: string | null; message?: string | null } | null | undefined): boolean;
  resetForTests(): void;
}

const RETRY_AFTER_MS = 24 * 60 * 60 * 1000;

export function optionalColumns(storageKey: string, columns: readonly string[]): OptionalColumns {
  let missingUntil: number | null = null;
  const names = new RegExp(`\\b(${columns.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`);

  const readMissingUntil = (): number => {
    if (missingUntil != null) return missingUntil;
    try {
      const stored = Number(localStorage.getItem(storageKey));
      missingUntil = Number.isFinite(stored) ? stored : 0;
    } catch {
      missingUntil = 0;
    }
    return missingUntil;
  };

  return {
    available: (nowMs = Date.now()) => nowMs >= readMissingUntil(),
    markMissing: (nowMs = Date.now()) => {
      missingUntil = nowMs + RETRY_AFTER_MS;
      try {
        localStorage.setItem(storageKey, String(missingUntil));
      } catch {
        // Storage may be blocked; the page load still remembers.
      }
    },
    strip: (write) => Object.fromEntries(Object.entries(write).filter(([key]) => !columns.includes(key))),
    isMissing: (error) => {
      if (!error) return false;
      const code = error.code ?? "";
      if (code !== "PGRST204" && code !== "42703") return false;
      return names.test(error.message ?? "");
    },
    resetForTests: () => {
      missingUntil = null;
    },
  };
}

export async function sendWithOptionalColumns<R extends { error: { code?: string | null; message?: string | null } | null }>(
  columns: OptionalColumns,
  write: Record<string, unknown>,
  send: (fields: Record<string, unknown>) => PromiseLike<R>,
): Promise<R> {
  const result = await send(write);
  if (!result.error || !columns.isMissing(result.error)) return result;
  columns.markMissing();
  return send(columns.strip(write));
}
