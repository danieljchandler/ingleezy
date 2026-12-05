import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { useClaimNewCard } from "./useNewCardBudget";
import { useRateSavedWord, type SavedWordSnapshot } from "./useReviewSavedDecks";
import { useReviewScheduleOptions } from "./useReviewScheduleOptions";
import { isFirstRating } from "@/lib/reviewOrder";
import { quizRating, type DebriefPlan, type QuizItem } from "@/lib/videoDebrief";

/**
 * The post-video debrief's data: the session plan, the look-ups that feed it,
 * and the reviews it writes back to My Words.
 */

/** A session request that failed, with what the page needs to choose its message. */
export class SessionPlanError extends Error {
  readonly status: number | null;
  /** The function's own error key (`subscription_required`, `no_transcript`, …). */
  readonly code: string | null;

  constructor(message: string, status: number | null, code: string | null) {
    super(message);
    this.name = "SessionPlanError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Turn a failed `functions.invoke` into a `SessionPlanError`.
 *
 * The function answers errors as JSON `{ error, message }`; supabase-js keeps
 * that body on `error.context`. The message shown is the function's own when
 * it sent one, the fallback otherwise.
 */
export async function sessionPlanError(error: unknown, fallback: string): Promise<SessionPlanError> {
  const context = (error as { context?: Response } | null)?.context;
  const status = typeof context?.status === "number" ? context.status : null;
  let code: string | null = null;
  let message: string | null = null;
  try {
    const body = (await context?.clone().json()) as { error?: unknown; message?: unknown } | undefined;
    code = typeof body?.error === "string" ? body.error : null;
    message = typeof body?.message === "string" ? body.message : null;
  } catch {
    // Not JSON; the status is all there is.
  }
  return new SessionPlanError(message ?? fallback, status, code);
}

/**
 * What this session covers: steps, the word quiz, the lines to shadow.
 *
 * Fetched once and kept for the life of the page. The quiz cards the learner
 * is answering are the ones the tutor is told about on every turn, so a
 * refetch mid-session that reshuffled them would put the two out of step.
 */
export function useDebriefPlan(videoId: string | undefined, enabled = true) {
  // The learner's own dialect: the tutor's Arabic, and their level, follow it.
  const { activeDialect } = useDialect();
  return useQuery({
    queryKey: ["video-debrief-plan", videoId, activeDialect],
    enabled: Boolean(videoId) && enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<DebriefPlan> => {
      const { data, error } = await supabase.functions.invoke("video-debrief", {
        body: { action: "plan", videoId, dialect: activeDialect },
      });
      if (error || !data) throw await sessionPlanError(error, "تعذّر تجهيز الجلسة. حاول بعد دقيقة.");
      return data as DebriefPlan;
    },
  });
}

/** A word the learner tapped for its meaning in a video. */
export interface WordLookup {
  english: string;
  arabic?: string | null;
  lineId?: string | null;
}

/**
 * Remember that the learner looked a word up in this video.
 *
 * Fire-and-forget: a tap that fails to record costs the debrief one quiz word,
 * never the learner their popover. One row per word per video (a second tap
 * is ignored rather than counted), keyed on the lower-cased word, and nothing
 * at all for a signed-out viewer.
 */
export function useRecordWordLookup(videoId: string | undefined) {
  const { user } = useAuth();
  return useCallback(
    (word: WordLookup) => {
      const english = word.english.trim().toLowerCase();
      // The table holds a word or a short phrase (60 characters); a longer tap
      // is not a look-up worth quizzing on.
      if (!user || !videoId || !english || english.length > 60) return;
      void supabase
        .from("video_word_lookups")
        .upsert(
          {
            user_id: user.id,
            video_id: videoId,
            word_english: english,
            word_arabic: word.arabic?.trim().slice(0, 120) || null,
            line_id: word.lineId?.slice(0, 64) ?? null,
          },
          { onConflict: "user_id,video_id,word_english", ignoreDuplicates: true },
        )
        .then(({ error }) => {
          if (error) console.warn("[debrief] look-up not recorded:", error.message);
        });
    },
    [user, videoId],
  );
}

const SNAPSHOT_COLUMNS =
  "id, ease_factor, difficulty, interval_days, repetitions, next_review_at, last_reviewed_at, lapses, " +
  "production_ease_factor, production_difficulty, production_interval_days, production_repetitions, " +
  "production_next_review_at, production_last_reviewed_at, production_lapses, is_leech";

/**
 * Count a quiz answer on a saved word as a review of its flashcard.
 *
 * Written through the same mutation and schedule options as the My Words
 * review, on the recognition side, so the debrief is one more place a word
 * gets reviewed rather than a second scheduler with its own idea of when the
 * word is due. Resolves to whether a card was updated; a word that is not in
 * My Words has no card to move.
 */
export function useDebriefWordReview() {
  const scheduleFor = useReviewScheduleOptions();
  const { rate } = useRateSavedWord();
  const claimNewCard = useClaimNewCard();

  return useCallback(
    async (item: QuizItem, correct: boolean): Promise<boolean> => {
      if (!item.vocabularyId) return false;
      const { data, error } = await supabase
        .from("user_vocabulary")
        .select(SNAPSHOT_COLUMNS)
        .eq("id", item.vocabularyId)
        .maybeSingle();
      if (error || !data) return false;
      const { id, ...card } = data as unknown as SavedWordSnapshot & { id: string };
      await rate.mutateAsync({
        wordId: id,
        card,
        rating: quizRating(correct),
        side: "recognition",
        // As in My Words: production stays locked until it has a schedule.
        productionLocked: card.production_next_review_at === null,
        scheduleOptions: scheduleFor(id),
      });
      // A word's first rating anywhere spends one of today's new cards, as it
      // would have in the review deck.
      if (isFirstRating("recognition", card)) claimNewCard.mutate();
      return true;
    },
    [scheduleFor, rate, claimNewCard],
  );
}
