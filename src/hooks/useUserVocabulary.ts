import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { toast } from "sonner";
import type { MomentFields } from "@/lib/clipMoment";

export interface UserVocabularyWord {
  id: string;
  user_id: string;
  word_arabic: string;
  word_english: string;
  word_family: string | null;
  source: string;
  ease_factor: number;
  difficulty: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  image_url: string | null;
  dialect: string;
  sentence_text: string | null;
  sentence_english: string | null;
  sentence_audio_url: string | null;
  word_audio_url: string | null;
  tags: string[] | null;
  deck_name: string | null;
  lapses?: number;
  is_leech?: boolean;
  production_next_review_at?: string | null;
  phonetic?: string | null;
  mnemonic?: string | null;
  source_video_id?: string | null;
  moment_video_id?: string | null;
  moment_start_ms?: number | null;
  moment_title?: string | null;
}

/** What a learner reads when the word they typed is one they already saved. */
export const DUPLICATE_WORD_MESSAGE = "هذه الكلمة موجودة بالفعل في قائمتك";

export const useUserVocabulary = (mixAll = false) => {
  const { user } = useAuth();
  const { activeDialect } = useDialect();

  return useQuery({
    queryKey: ["user-vocabulary", user?.id, mixAll ? "all" : activeDialect],
    queryFn: async () => {
      if (!user) return [];

      // Paged: an unbounded select stops at 1000 rows without saying so, and
      // there are already accounts near 2000 saved words. `id` breaks ties,
      // because an import writes hundreds of rows with one created_at and an
      // unstable order would repeat some across pages and drop others.
      return fetchAllRows<UserVocabularyWord>((from, to) => {
        let query = supabase
          .from("user_vocabulary")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to);
        if (!mixAll) query = query.eq("dialect", activeDialect);
        return query;
      });
    },
    enabled: !!user,
  });
};


export const useUserVocabularyDueCount = (mixAll = false) => {
  const { user } = useAuth();
  const { activeDialect } = useDialect();

  return useQuery({
    queryKey: ["user-vocabulary-due", user?.id, mixAll ? "all" : activeDialect],
    queryFn: async () => {
      if (!user) return { dueCount: 0, totalCount: 0 };
      
      const now = new Date().toISOString();
      
      let dueQuery = supabase
        .from("user_vocabulary")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id)
        .lte("next_review_at", now) as any;
      if (!mixAll) dueQuery = dueQuery.eq("dialect", activeDialect);

      const { count: recogDueCount, error: dueError } = await dueQuery;
      if (dueError) throw dueError;

      let prodDueQuery = supabase
        .from("user_vocabulary")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id)
        .not("production_next_review_at", "is", null)
        .lte("production_next_review_at", now) as any;
      if (!mixAll) prodDueQuery = prodDueQuery.eq("dialect", activeDialect);

      const { count: prodDueCount, error: prodErr } = await prodDueQuery;
      if (prodErr) throw prodErr;

      const dueCount = (recogDueCount || 0) + (prodDueCount || 0);

      let totalQuery = supabase
        .from("user_vocabulary")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id) as any;
      if (!mixAll) totalQuery = totalQuery.eq("dialect", activeDialect);

      const { count: totalCount, error: totalError } = await totalQuery;
      if (totalError) throw totalError;

      return { 
        dueCount: dueCount || 0, 
        totalCount: totalCount || 0 
      };
    },
    enabled: !!user,
  });
};

export const useAddUserVocabulary = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeDialect } = useDialect();

  return useMutation({
    mutationFn: async (word: {
      word_arabic: string;
      word_english: string;
      word_family?: string;
      transliteration?: string;
      source?: string;
      sentence_text?: string;
      sentence_english?: string;
      sentence_audio_url?: string;
      word_audio_url?: string;
      dialect?: string;
      /** The Discover video it was saved from: what the post-video debrief quizzes on. */
      source_video_id?: string;
    } & MomentFields) => {
      if (!user) throw new Error("Must be logged in");

      const row: Record<string, unknown> = {
        user_id: user.id,
        word_arabic: word.word_arabic,
        word_english: word.word_english,
        word_family: word.word_family || null,
        transliteration: word.transliteration || null,
        source: word.source || "transcription",
        sentence_text: word.sentence_text || null,
        sentence_english: word.sentence_english || null,
        sentence_audio_url: word.sentence_audio_url || null,
        word_audio_url: word.word_audio_url || null,
        dialect: word.dialect || activeDialect,
      };
      if (word.source_video_id) row.source_video_id = word.source_video_id;
      if (word.moment_video_id) {
        row.moment_video_id = word.moment_video_id;
        row.moment_start_ms = word.moment_start_ms ?? null;
        row.moment_end_ms = word.moment_end_ms ?? null;
        row.moment_title = word.moment_title ?? null;
      }

      const insert = (values: Record<string, unknown>) =>
        supabase
          .from("user_vocabulary")
          .insert(values as never)
          .select()
          .single();

      let { data, error } = await insert(row);
      // `source_video_id` and the moment arrive by migration, and a migration merged on
      // GitHub is not live until it is applied to the project. Until then
      // PostgREST rejects the unknown column (PGRST204), and losing the video
      // link is a much smaller failure than losing the word.
      if (error?.code === "PGRST204" && ("source_video_id" in row || "moment_video_id" in row)) {
        const withoutVideo = Object.fromEntries(
          Object.entries(row).filter(([column]) => column !== "source_video_id" && !column.startsWith("moment_")),
        );
        ({ data, error } = await insert(withoutVideo));
      }

      if (error) {
        // Handle duplicate word
        if (error.code === "23505") {
          throw new Error(DUPLICATE_WORD_MESSAGE);
        }
        throw error;
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
    },
  });
};

export const useDeleteUserVocabulary = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (wordId: string) => {
      const { error } = await supabase
        .from("user_vocabulary")
        .delete()
        .eq("id", wordId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
      queryClient.invalidateQueries({ queryKey: ["srs-stats"] });
    },
  });
};

/** The parts of a card a learner can put right. */
export interface WordEdit {
  word_english: string;
  word_arabic: string;
  sentence_english: string | null;
  sentence_text: string | null;
  tags: string[] | null;
}

/**
 * Correct a saved word. The schedule is left alone: it is about the card, and
 * fixing a typo is not forgetting it.
 *
 * What was made from the old text goes with it: a recording of the old
 * spelling would teach the mistake, and the review page makes a new one.
 */
export const useUpdateUserVocabulary = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ word, edit }: { word: UserVocabularyWord; edit: WordEdit }) => {
      const { error } = await supabase
        .from("user_vocabulary")
        .update({
          ...edit,
          ...(edit.word_english !== word.word_english && { word_audio_url: null, word_family: null, phonetic: null }),
          ...(edit.sentence_text !== word.sentence_text && { sentence_audio_url: null }),
        })
        .eq("id", word.id);
      if (error) throw error.code === "23505" ? new Error(DUPLICATE_WORD_MESSAGE) : error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
    },
  });
};

/** Put deleted words back as they were, schedule included: the undo of a delete. */
export const useRestoreUserVocabulary = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (words: UserVocabularyWord[]) => {
      // The list selects every column, so the row in hand is the whole row.
      const { error } = await supabase.from("user_vocabulary").insert(words);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
      queryClient.invalidateQueries({ queryKey: ["srs-stats"] });
    },
  });
};

export type ReviewCardType = "recognition" | "production";

export const LEECH_THRESHOLD = 6;

export const useUpdateUserVocabularyReview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      wordId,
      stability,
      difficulty,
      intervalDays,
      repetitions,
      nextReviewAt,
      cardType = "recognition",
      rating,
      productionLocked,
      currentLapses = 0,
      currentProductionLapses = 0,
    }: {
      wordId: string;
      stability: number;
      difficulty: number;
      intervalDays: number;
      repetitions: number;
      nextReviewAt: Date;
      cardType?: ReviewCardType;
      rating?: string;
      productionLocked?: boolean;
      currentLapses?: number;
      currentProductionLapses?: number;
    }) => {
      const nowIso = new Date().toISOString();
      const failed = rating === "again";
      const newLapses = failed && cardType === "recognition"
        ? currentLapses + 1
        : currentLapses;
      const newProdLapses = failed && cardType === "production"
        ? currentProductionLapses + 1
        : currentProductionLapses;
      const leechTrackingEnabled = (() => {
        try {
          const raw = localStorage.getItem("ingleezy:leech-tracking-enabled");
          return raw === null ? true : raw === "true";
        } catch {
          return true;
        }
      })();
      const isLeech = leechTrackingEnabled
        ? Math.max(newLapses, newProdLapses) >= LEECH_THRESHOLD
        : false;

      const update: Record<string, unknown> =
        cardType === "production"
          ? {
              production_ease_factor: stability,
              production_difficulty: difficulty,
              production_interval_days: Math.max(0, Math.round(intervalDays)),
              production_repetitions: repetitions,
              production_next_review_at: nextReviewAt.toISOString(),
              production_last_reviewed_at: nowIso,
              production_lapses: newProdLapses,
              is_leech: isLeech,
            }
          : {
              ease_factor: stability,
              difficulty,
              interval_days: Math.max(0, Math.round(intervalDays)),
              repetitions,
              next_review_at: nextReviewAt.toISOString(),
              last_reviewed_at: nowIso,
              lapses: newLapses,
              is_leech: isLeech,
            };

      // Unlock production card on first successful recognition rating (Good/Easy)
      if (
        cardType === "recognition" &&
        productionLocked &&
        (rating === "good" || rating === "easy")
      ) {
        update.production_next_review_at = nowIso;
      }

      const { error } = await supabase
        .from("user_vocabulary")
        .update(update as any)
        .eq("id", wordId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
      // Note: do NOT invalidate "user-vocabulary-due-words" here — the review
      // page advances its own currentIndex; refetching mid-session would shift
      // the array out from under us and skip cards.
    },
  });
};

export const useUpdateUserVocabularyImage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ wordId, imageUrl }: { wordId: string; imageUrl: string }) => {
      const { error } = await supabase
        .from("user_vocabulary")
        .update({ image_url: imageUrl } as any)
        .eq("id", wordId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
    },
  });
};

export interface BulkVocabInput {
  word_arabic: string;
  word_english: string;
  word_family?: string | null;
  source?: string;
  word_audio_url?: string | null;
  image_url?: string | null;
  dialect?: string;
}

/**
 * Bulk-add words to the user's vocabulary, skipping duplicates per
 * (user_id, word_arabic, dialect). Returns counts so callers can show a toast.
 */
export const useBulkAddUserVocabulary = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeDialect } = useDialect();

  return useMutation({
    mutationFn: async (
      args: { words: BulkVocabInput[]; source?: string; dialect?: string },
    ): Promise<{ added: number; skipped: number; total: number }> => {
      if (!user) throw new Error("Must be logged in");
      const dialect = args.dialect || activeDialect;
      const source = args.source || "bulk";
      const total = args.words.length;
      if (total === 0) return { added: 0, skipped: 0, total: 0 };

      const rows = args.words.map((w) => ({
        user_id: user.id,
        word_arabic: w.word_arabic,
        word_english: w.word_english,
        word_family: w.word_family ?? null,
        source: w.source ?? source,
        word_audio_url: w.word_audio_url ?? null,
        image_url: w.image_url ?? null,
        dialect: w.dialect || dialect,
      }));

      const { data, error } = await supabase
        .from("user_vocabulary")
        .upsert(rows as any, {
          // Keyed on the ENGLISH: post-flip the card's identity is the word
          // being learned, and distinct English words routinely share one
          // gloss ("big" and "large" are both كبير). Conflicting on the Arabic
          // dropped the second as a duplicate of the first.
          onConflict: "user_id,word_english,dialect",
          ignoreDuplicates: true,
        })
        .select("id");
      if (error) throw error;
      const added = data?.length ?? 0;
      return { added, skipped: total - added, total };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
      queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
    },
  });
};
