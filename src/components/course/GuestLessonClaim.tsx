import { useEffect, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useUpsertLessonProgress } from "@/hooks/useLessonProgress";
import { useSubmitReview, type WordReview } from "@/hooks/useReview";
import { supabase } from "@/integrations/supabase/client";
import { keepGuestLesson, readGuestLessons, takeGuestLessons } from "@/lib/guestLessons";

/**
 * Moves lessons finished before signing in into the account, on whichever page
 * the learner arrives: sign-up, sign-in and the emailed link all land in
 * different places.
 */
export function GuestLessonClaim() {
  const { user } = useAuth();
  const userId = user?.id;
  // The inner half reads the review schedule, so it exists only when needed.
  // Asked once per sign-in: it must stay mounted after it empties the store.
  const waiting = useMemo(() => !!userId && readGuestLessons().length > 0, [userId]);
  return userId && waiting ? <Claim key={userId} userId={userId} /> : null;
}

function Claim({ userId }: { userId: string }) {
  const { mutateAsync: saveProgress } = useUpsertLessonProgress();
  const { mutateAsync: submitReview } = useSubmitReview();
  // Every `useAuth` finds the session for itself, and until the two hooks above
  // have, they save nothing. This one asks last, so it knows last.
  const signedIn = useAuth().user?.id === userId;

  useEffect(() => {
    if (!signedIn) return;
    const lessons = takeGuestLessons();
    void (async () => {
      for (const lesson of lessons) {
        try {
          const saved = await saveProgress({ lessonId: lesson.lessonId, completed: true, score: lesson.score, wordsSeen: lesson.total, wordsTotal: lesson.total });
          if (!saved) throw new Error("not signed in");
        } catch {
          // Kept for the next visit.
          keepGuestLesson(lesson);
          continue;
        }
        try {
          const { data, error } = await supabase
            .from("word_reviews")
            .select("word_id")
            .eq("user_id", userId)
            .in("word_id", lesson.words.map((w) => w.id));
          if (error) throw error;
          // A word already in review keeps the schedule it has earned.
          const known = new Set((data ?? []).map((r) => r.word_id));
          for (const word of lesson.words) {
            if (known.has(word.id)) continue;
            await submitReview({ wordId: word.id, rating: word.correct ? "good" : "again", currentReview: null as WordReview | null });
          }
        } catch (err) {
          console.warn("[lesson] words from before sign-in not added to review", err);
        }
      }
    })();
    // Once per sign-in, not on every new mutation object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  return null;
}
