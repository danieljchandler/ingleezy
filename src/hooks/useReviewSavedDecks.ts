import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LEECH_THRESHOLD } from "@/hooks/useUserVocabulary";
import { PHRASE_LEECH_THRESHOLD } from "@/hooks/useUserPhrases";
import { sendWithOptionalColumns } from "@/lib/reviewOptionalColumns";
import { savedRatingColumns, savedRatingFields, undoneRatingFields } from "@/lib/reviewRatingFields";
import {
  calculateNextReview,
  elapsedDaysSince,
  type Rating,
  type ScheduleOptions,
} from "@/lib/spacedRepetition";

export type SavedCardSide = "recognition" | "production";

export interface SavedWordSnapshot {
  ease_factor: number;
  difficulty: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  lapses: number;
  production_ease_factor: number;
  production_difficulty: number;
  production_interval_days: number;
  production_repetitions: number;
  production_next_review_at: string | null;
  production_last_reviewed_at: string | null;
  production_lapses: number;
  is_leech: boolean;
}

export interface SavedPhraseSnapshot {
  ease_factor: number;
  difficulty: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  lapses: number;
  is_leech: boolean;
}

function readLeechTrackingEnabled(): boolean {
  try {
    const raw = localStorage.getItem("ingleezy:leech-tracking-enabled");
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

export function buildSavedWordUpdate(args: {
  card: SavedWordSnapshot;
  rating: Rating;
  side: SavedCardSide;
  productionLocked?: boolean;
  scheduleOptions?: ScheduleOptions;
  now?: Date;
}): Record<string, unknown> {
  const now = args.now ?? new Date();
  const nowIso = now.toISOString();
  const prod = args.side === "production";
  const stability = prod ? Number(args.card.production_ease_factor) || 0 : Number(args.card.ease_factor) || 0;
  const difficulty = prod ? Number(args.card.production_difficulty) || 5 : Number(args.card.difficulty) || 5;
  const intervalDays = prod ? args.card.production_interval_days ?? 0 : args.card.interval_days ?? 0;
  const repetitions = prod ? args.card.production_repetitions ?? 0 : args.card.repetitions ?? 0;
  const lastAt = prod ? args.card.production_last_reviewed_at : args.card.last_reviewed_at;

  const result = calculateNextReview(
    args.rating,
    stability,
    difficulty,
    intervalDays,
    repetitions,
    elapsedDaysSince(lastAt),
    args.scheduleOptions,
  );

  const failed = args.rating === "again";
  const newLapses = failed && !prod ? (args.card.lapses ?? 0) + 1 : (args.card.lapses ?? 0);
  const newProdLapses = failed && prod ? (args.card.production_lapses ?? 0) + 1 : (args.card.production_lapses ?? 0);
  const isLeech = readLeechTrackingEnabled()
    ? Math.max(newLapses, newProdLapses) >= LEECH_THRESHOLD
    : false;

  const update: Record<string, unknown> = prod
    ? {
        production_ease_factor: result.stability,
        production_difficulty: result.difficulty,
        production_interval_days: Math.max(0, Math.round(result.intervalDays)),
        production_repetitions: result.repetitions,
        production_next_review_at: result.nextReviewAt.toISOString(),
        production_last_reviewed_at: nowIso,
        production_lapses: newProdLapses,
        is_leech: isLeech,
      }
    : {
        ease_factor: result.stability,
        difficulty: result.difficulty,
        interval_days: Math.max(0, Math.round(result.intervalDays)),
        repetitions: result.repetitions,
        next_review_at: result.nextReviewAt.toISOString(),
        last_reviewed_at: nowIso,
        lapses: newLapses,
        is_leech: isLeech,
      };

  if (!prod && args.productionLocked && (args.rating === "good" || args.rating === "easy")) {
    update.production_next_review_at = nowIso;
  }

  return {
    ...update,
    ...savedRatingFields(args.rating, nowIso, now.getTime()),
  };
}

export function buildSavedPhraseUpdate(args: {
  card: SavedPhraseSnapshot;
  rating: Rating;
  scheduleOptions?: ScheduleOptions;
  now?: Date;
}): Record<string, unknown> {
  const now = args.now ?? new Date();
  const nowIso = now.toISOString();
  const result = calculateNextReview(
    args.rating,
    Number(args.card.ease_factor) || 0,
    Number(args.card.difficulty) || 5,
    args.card.interval_days ?? 0,
    args.card.repetitions ?? 0,
    elapsedDaysSince(args.card.last_reviewed_at),
    args.scheduleOptions,
  );
  const newLapses = args.rating === "again" ? (args.card.lapses ?? 0) + 1 : (args.card.lapses ?? 0);
  const isLeech = readLeechTrackingEnabled() && newLapses >= PHRASE_LEECH_THRESHOLD;

  return {
    ease_factor: result.stability,
    difficulty: result.difficulty,
    interval_days: Math.max(0, Math.round(result.intervalDays)),
    repetitions: result.repetitions,
    next_review_at: result.nextReviewAt.toISOString(),
    last_reviewed_at: nowIso,
    lapses: newLapses,
    is_leech: isLeech,
    ...savedRatingFields(args.rating, nowIso, now.getTime()),
  };
}

export function useRateSavedWord() {
  const queryClient = useQueryClient();

  const rate = useMutation({
    mutationFn: async (args: {
      wordId: string;
      card: SavedWordSnapshot;
      rating: Rating;
      side: SavedCardSide;
      productionLocked?: boolean;
      scheduleOptions?: ScheduleOptions;
    }) => {
      const write = buildSavedWordUpdate(args);
      const { error } = await sendWithOptionalColumns(savedRatingColumns, write, (fields) =>
        supabase
          .from("user_vocabulary")
          .update(fields as never)
          .eq("id", args.wordId),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
    },
  });

  const restore = useMutation({
    mutationFn: async (args: { wordId: string; snapshot: SavedWordSnapshot }) => {
      const write: Record<string, unknown> = {
        ...args.snapshot,
        ...undoneRatingFields(),
      };
      const { error } = await sendWithOptionalColumns(savedRatingColumns, write, (fields) =>
        supabase
          .from("user_vocabulary")
          .update(fields as never)
          .eq("id", args.wordId),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
    },
  });

  return { rate, restore };
}

export function useRateSavedPhrase() {
  const queryClient = useQueryClient();

  const rate = useMutation({
    mutationFn: async (args: {
      phraseId: string;
      card: SavedPhraseSnapshot;
      rating: Rating;
      scheduleOptions?: ScheduleOptions;
    }) => {
      const write = buildSavedPhraseUpdate(args);
      const { error } = await sendWithOptionalColumns(savedRatingColumns, write, (fields) =>
        supabase
          .from("user_phrases")
          .update(fields as never)
          .eq("id", args.phraseId),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      // Not "user-phrases-due": the review page walks that list by index, and
      // refetching it mid-session drops the rated card and skips the next one.
      queryClient.invalidateQueries({ queryKey: ["user-phrases"] });
      queryClient.invalidateQueries({ queryKey: ["user-phrases-due-count"] });
    },
  });

  const restore = useMutation({
    mutationFn: async (args: { phraseId: string; snapshot: SavedPhraseSnapshot }) => {
      const write: Record<string, unknown> = {
        ...args.snapshot,
        ...undoneRatingFields(),
      };
      const { error } = await sendWithOptionalColumns(savedRatingColumns, write, (fields) =>
        supabase
          .from("user_phrases")
          .update(fields as never)
          .eq("id", args.phraseId),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-phrases"] });
      queryClient.invalidateQueries({ queryKey: ["user-phrases-due-count"] });
    },
  });

  return { rate, restore };
}
