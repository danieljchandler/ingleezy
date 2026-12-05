import type { RelearnEntry } from "@/lib/reviewRelearn";

/** Taking back a rating inside a review session without refetching the list. */
export interface ReviewSessionState<T> {
  list: T[];
  index: number;
  relearn: RelearnEntry<T>[];
  mainDone: boolean;
}

export interface RatingTaken<T> {
  card: T;
  fromRelearn: RelearnEntry<T> | null;
  pushed: RelearnEntry<T> | null;
  mainDoneBefore: boolean;
}

export function undoRatingInSession<T>(
  state: ReviewSessionState<T>,
  taken: RatingTaken<T>,
  sameCard: (a: T, b: T) => boolean,
): ReviewSessionState<T> {
  const relearn = state.relearn.filter((entry) => entry !== taken.pushed);

  if (taken.fromRelearn) {
    return {
      list: state.list,
      index: state.index,
      relearn: [taken.fromRelearn, ...relearn],
      mainDone: taken.mainDoneBefore,
    };
  }

  const foundAt = state.list.findIndex((card) => sameCard(card, taken.card));
  const others = state.list.filter((card) => !sameCard(card, taken.card));
  const at = foundAt >= 0 && foundAt < state.index ? foundAt : Math.min(Math.max(state.index, 0), others.length);
  return {
    list: [...others.slice(0, at), taken.card, ...others.slice(at)],
    index: at,
    relearn,
    mainDone: taken.mainDoneBefore,
  };
}
