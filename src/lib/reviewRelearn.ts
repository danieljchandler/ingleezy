/**
 * The in-session relearn queue: failed cards (Again, or Hard while learning)
 * return a few cards later so relearning happens inside the session.
 */
export interface RelearnEntry<T> {
  card: T;
  dueAtCount: number;
}

export const RELEARN_GAP = 7;

export function pushRelearn<T>(
  queue: RelearnEntry<T>[],
  card: T,
  sessionCount: number,
  gap: number = RELEARN_GAP,
): RelearnEntry<T>[] {
  return [...queue, { card, dueAtCount: sessionCount + gap }];
}

export function nextRelearn<T>(
  queue: RelearnEntry<T>[],
  sessionCount: number,
  mainExhausted: boolean,
): RelearnEntry<T> | null {
  const head = queue[0];
  if (!head) return null;
  return mainExhausted || head.dueAtCount <= sessionCount ? head : null;
}

export function withoutServed<T>(
  queue: RelearnEntry<T>[],
  list: readonly T[],
  sameCard: (a: T, b: T) => boolean,
): RelearnEntry<T>[] {
  const kept = queue.filter((entry) => !list.some((card) => sameCard(card, entry.card)));
  return kept.length === queue.length ? queue : kept;
}
