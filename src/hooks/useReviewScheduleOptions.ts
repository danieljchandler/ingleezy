import { useCallback } from "react";
import type { ScheduleOptions } from "@/lib/spacedRepetition";
import { useDesiredRetention } from "@/hooks/useDesiredRetention";
import { useFsrsCalibration } from "@/hooks/useFsrsCalibration";
import { useFsrsWeights } from "@/hooks/useFsrsWeights";

/**
 * Shared FSRS-6 schedule options for both rating paths and RatingButtons
 * interval previews: desired retention, calibration multiplier, fitted weights,
 * and per-card fuzz seed.
 */
export function useReviewScheduleOptions(): (cardId: string) => ScheduleOptions {
  const desiredRetention = useDesiredRetention();
  const stabilityMultiplier = useFsrsCalibration();
  const { weights } = useFsrsWeights();
  return useCallback(
    (cardId: string) => ({ desiredRetention, stabilityMultiplier, weights, fuzzSeed: cardId }),
    [desiredRetention, stabilityMultiplier, weights],
  );
}
