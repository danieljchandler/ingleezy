import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getSRSStageByStability } from "@/lib/srsStats";
import { effectiveStreak, STREAK_COLUMNS } from "@/lib/streak";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { localDateKey } from "@/lib/localDate";

/** What both decks are read down to: one shape, treated alike. */
interface WordRow {
  repetitions?: number | null;
  ease_factor?: number | null;
  review_count?: number | null;
  correct_count?: number | null;
  created_at?: string | null;
  word_arabic?: string | null;
  word_english?: string | null;
}

const DAY_MS = 86_400_000;
/** The accuracy trend covers this many weeks, and the review log is read that far back. */
const TREND_WEEKS = 4;

export interface AnalyticsData {
  totalWords: number;
  masteredWords: number;
  learningWords: number;
  newWords: number;
  totalReviews: number;
  accuracy: number;
  currentStreak: number;
  longestStreak: number;
  totalXP: number;
  level: number;
  stageBreakdown: { stage: string; count: number }[];
  dailyActivity: { date: string; reviews: number; correct: number }[];
  challengeStreak: number;
  challengesCompleted: number;
  vocabGrowth: { date: string; total: number }[];
  /** The last four weeks, oldest first; `accuracy` is null for a week with no reviews. */
  weeklyAccuracy: { week: string; accuracy: number | null; reviews: number }[];
  /** The review log could not be read: the two series above are unknown, not empty. */
  historyFailed: boolean;
  topMistakes: { word: string; meaning: string; errorRate: number }[];
  studyMinutes: number;
  wordsLearnedThisWeek: number;
}

const STAGE_ORDER = ["NEW", "STAGE_1", "STAGE_2", "STAGE_3", "STAGE_4", "STAGE_5"];
const STAGE_LABELS: Record<string, string> = {
  NEW: "جديدة",
  STAGE_1: "بدأت بها",
  STAGE_2: "مألوفة",
  STAGE_3: "متمرّن عليها",
  STAGE_4: "قوية",
  STAGE_5: "متقنة",
};

export function useLearningAnalytics() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["learning-analytics", user?.id],
    queryFn: async (): Promise<AnalyticsData> => {
      if (!user) throw new Error("Not authenticated");

      const today = new Date();
      const logStart = new Date(today.getTime() - TREND_WEEKS * 7 * DAY_MS);

      // Both word sources and the log are paged: an unbounded select stops at
      // 1000 rows without an error, which under-reports for whoever studies most.
      // The word sources drive nearly every figure, so either failing fails the
      // query; the log feeds two charts, which say so on their own.
      const [wordReviews, userVocab, reviewLog, streakRes, xpRes, challengeRes] = await Promise.all([
        fetchAllRows<WordRow>((from, to) =>
          supabase
            .from("word_reviews")
            .select("repetitions, ease_factor, review_count, correct_count, created_at")
            .eq("user_id", user.id)
            .order("id")
            .range(from, to),
        ),
        fetchAllRows<WordRow>((from, to) =>
          supabase
            .from("user_vocabulary")
            .select("repetitions, ease_factor, review_count, correct_count, created_at, word_arabic, word_english")
            .eq("user_id", user.id)
            .order("id")
            .range(from, to),
        ),
        fetchAllRows<{ rating: string | null; reviewed_at: string }>((from, to) =>
          supabase
            .from("review_log")
            .select("rating, reviewed_at")
            .eq("user_id", user.id)
            .gte("reviewed_at", logStart.toISOString())
            .not("rating", "is", null)
            .order("id")
            .range(from, to),
        ).catch(() => null),
        supabase
          .from("review_streaks")
          .select(STREAK_COLUMNS)
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("user_xp")
          .select("total_xp, level")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("daily_challenge_completions")
          .select("challenge_date, score, max_score")
          .eq("user_id", user.id)
          .order("challenge_date", { ascending: false }),
      ]);

      const allWords: WordRow[] = [...wordReviews, ...userVocab];

      const totalWords = allWords.length;
      const totalReviews = allWords.reduce((sum, w) => sum + (w.review_count || 0), 0);
      const totalCorrect = allWords.reduce((sum, w) => sum + (w.correct_count || 0), 0);
      const accuracy = totalReviews > 0 ? Math.round((totalCorrect / totalReviews) * 100) : 0;

      // Stage breakdown.
      //
      // This used to read the persisted `stage` column, which only the Anki
      // importer ever writes — the review paths never update it, so for words
      // added in-app it stayed at its database default no matter how much you
      // reviewed, and this chart never moved. (Its repetition fallback was dead
      // too: it read `repetitions`, which wasn't in the SELECT.)
      //
      // Derive the stage from live SRS state instead, using the same helper as
      // useSRSStats so every screen agrees.
      const stageCounts: Record<string, number> = {};
      STAGE_ORDER.forEach((s) => (stageCounts[s] = 0));
      const SRS_STAGE_TO_BUCKET: Record<ReturnType<typeof getSRSStageByStability>, string> = {
        new: "NEW",
        learning: "STAGE_1",
        familiar: "STAGE_2",
        practiced: "STAGE_3",
        strong: "STAGE_4",
        mastered: "STAGE_5",
      };
      allWords.forEach((w) => {
        const reps = w.repetitions ?? 0;
        const stability = w.ease_factor ?? 0;
        stageCounts[SRS_STAGE_TO_BUCKET[getSRSStageByStability(reps, stability)]]++;
      });

      const stageBreakdown = STAGE_ORDER.map((stage) => ({
        stage: STAGE_LABELS[stage] || stage,
        count: stageCounts[stage] || 0,
      }));

      const masteredWords = stageCounts["STAGE_5"] || 0;
      const newWords = stageCounts["NEW"] || 0;
      const learningWords = totalWords - masteredWords - newWords;

      // What was really reviewed, from the log: the deck rows only know when a
      // word was last seen, so a word reviewed on five days counted on one.
      const log = reviewLog ?? [];
      const dailyMap: Record<string, { reviews: number; correct: number }> = {};
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        dailyMap[localDateKey(d)] = { reviews: 0, correct: 0 };
      }
      const weeks = Array.from({ length: TREND_WEEKS }, () => ({ reviews: 0, correct: 0 }));
      for (const row of log) {
        const at = new Date(row.reviewed_at);
        const correct = row.rating !== "again" ? 1 : 0;
        const day = dailyMap[localDateKey(at)];
        if (day) {
          day.reviews += 1;
          day.correct += correct;
        }
        const week = weeks[Math.floor((at.getTime() - logStart.getTime()) / (7 * DAY_MS))];
        if (week) {
          week.reviews += 1;
          week.correct += correct;
        }
      }
      const dailyActivity = Object.entries(dailyMap).map(([date, data]) => ({ date, ...data }));
      const weeklyAccuracy = weeks.map(({ reviews, correct }, i) => ({
        week: localDateKey(new Date(logStart.getTime() + i * 7 * DAY_MS)),
        reviews,
        accuracy: reviews > 0 ? Math.round((correct / reviews) * 100) : null,
      }));

      // Vocab growth over time (cumulative words added by date)
      const growthMap: Record<string, number> = {};
      allWords.forEach((w) => {
        if (w.created_at) {
          const d = new Date(w.created_at).toISOString().split("T")[0];
          growthMap[d] = (growthMap[d] || 0) + 1;
        }
      });

      const sortedDates = Object.keys(growthMap).sort();
      let cumulative = 0;
      const vocabGrowth = sortedDates.map((date) => {
        cumulative += growthMap[date];
        return { date, total: cumulative };
      });

      // The words missed most often. One miss is not a pattern.
      const topMistakes = userVocab
        .map((w) => ({
          word: w.word_english?.trim() ?? "",
          meaning: w.word_arabic?.trim() ?? "",
          reviews: w.review_count ?? 0,
          missed: Math.max(0, (w.review_count ?? 0) - (w.correct_count ?? 0)),
        }))
        .filter((w) => w.word && w.reviews >= 2 && w.missed > 0)
        .map(({ word, meaning, reviews, missed }) => ({ word, meaning, errorRate: Math.round((missed / reviews) * 100) }))
        .sort((a, b) => b.errorRate - a.errorRate)
        .slice(0, 5);

      // Words learned this week
      const weekAgo = new Date(today);
      weekAgo.setDate(today.getDate() - 7);
      const wordsLearnedThisWeek = allWords.filter((w) => {
        if (!w.created_at) return false;
        return new Date(w.created_at) >= weekAgo;
      }).length;

      // Estimated study minutes (rough: 1 review ≈ 0.5 min)
      const studyMinutes = Math.round(totalReviews * 0.5);

      const challenges = challengeRes.data ?? [];

      // Consecutive-day daily-challenge streak, counted back from today. The
      // streak stays "current" if today isn't done yet but yesterday was.
      const toLocalKey = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const challengeDates = new Set(
        challenges.map((c) => String(c.challenge_date).slice(0, 10)),
      );
      let challengeStreak = 0;
      const cursor = new Date();
      cursor.setHours(0, 0, 0, 0);
      if (!challengeDates.has(toLocalKey(cursor))) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while (challengeDates.has(toLocalKey(cursor))) {
        challengeStreak++;
        cursor.setDate(cursor.getDate() - 1);
      }

      return {
        totalWords,
        masteredWords,
        learningWords,
        newWords,
        totalReviews,
        accuracy,
        currentStreak: effectiveStreak(streakRes.data),
        longestStreak: streakRes.data?.longest_streak || 0,
        totalXP: xpRes.data?.total_xp || 0,
        level: xpRes.data?.level || 1,
        stageBreakdown,
        dailyActivity,
        challengeStreak,
        challengesCompleted: challenges.length,
        vocabGrowth,
        weeklyAccuracy,
        historyFailed: reviewLog === null,
        topMistakes,
        studyMinutes,
        wordsLearnedThisWeek,
      };
    },
    enabled: !!user,
    staleTime: 60 * 1000,
  });
}

export { STAGE_LABELS };
