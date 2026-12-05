import { useCallback, useRef } from "react";
import { useAddXP, useIncrementReviews } from "@/hooks/useGamification";

export const REVIEW_XP = 10;

/**
 * The reward for a saved rating on the saved decks (My Words, My Phrases):
 * the flat review XP and one more review toward the week's goal, the same as
 * the curriculum deck pays every rating.
 *
 * An Undo takes a rating back, but XP cannot be taken back (`award_xp` only
 * adds). So the next rating of the card undone is not paid again during this
 * page session.
 */
export function useReviewReward() {
  const addXP = useAddXP();
  const incrementReviews = useIncrementReviews();
  const latest = useRef({ addXP, incrementReviews });
  latest.current = { addXP, incrementReviews };
  const undone = useRef(new Set<string>());

  /** Pay for a saved rating of `card` (a card's id, and its side where it has two). */
  const rewardRating = useCallback((card: string): boolean => {
    if (undone.current.delete(card)) return false;
    latest.current.addXP.mutate({ amount: REVIEW_XP, reason: "review" });
    latest.current.incrementReviews.mutate({});
    return true;
  }, []);

  /** A rating of `card` was undone: its next rating this session is not paid again. */
  const ratingUndone = useCallback((card: string): void => {
    undone.current.add(card);
  }, []);

  return { rewardRating, ratingUndone };
}
