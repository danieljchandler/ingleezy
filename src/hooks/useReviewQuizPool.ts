import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { forDialect, modulesFor } from "@/lib/glosses";

/** An entry the quiz can offer as a wrong option or distractor. */
export interface QuizPoolEntry {
  arabic: string;
  english: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  dialect?: string | null;
}

const POOL_SIZE = 300;

function usable(
  rows: Array<{
    arabic: string | null;
    english: string | null;
    imageUrl?: string | null;
    audioUrl?: string | null;
    dialect?: string | null;
  }>,
): QuizPoolEntry[] {
  return rows
    .map((row) => ({
      arabic: (row.arabic ?? "").trim(),
      english: (row.english ?? "").trim(),
      imageUrl: row.imageUrl ?? null,
      audioUrl: row.audioUrl ?? null,
      dialect: row.dialect ?? null,
    }))
    .filter((row) => row.arabic !== "" && row.english !== "");
}

/**
 * Wrong options for the quiz's choice questions, drawn from the curriculum deck.
 * Only fetches while quiz style is active (`enabled`), and turns query failures
 * into an empty pool so individual cards fall back gracefully to flip cards.
 */
export function useCurriculumWordPool(dialect: string, mixAll: boolean, enabled = true) {
  return useQuery({
    queryKey: ["quiz-pool", "curriculum", mixAll ? "all" : dialect],
    enabled,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<QuizPoolEntry[]> => {
      let query = supabase
        .from("vocabulary_words")
        .select("word_arabic, word_english, image_url, audio_url, dialect_module, glosses")
        .order("display_order")
        .limit(POOL_SIZE);
      if (!mixAll) query = query.in("dialect_module", modulesFor(dialect));
      const { data, error } = await query;
      if (error) return [];
      return usable(
        (data ?? []).map((word) => forDialect(word, dialect)).map((row) => ({
          arabic: row.word_arabic,
          english: row.word_english,
          imageUrl: row.image_url,
          audioUrl: row.audio_url,
          dialect: row.dialect_module ?? dialect,
        })),
      );
    },
  });
}

export function useSavedWordPool(dialect: string, mixAll: boolean, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["quiz-pool", "my-words", user?.id, mixAll ? "all" : dialect],
    enabled: enabled && !!user,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<QuizPoolEntry[]> => {
      if (!user) return [];
      let query = supabase
        .from("user_vocabulary")
        .select("word_arabic, word_english, image_url, word_audio_url, dialect")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(POOL_SIZE);
      if (!mixAll) query = query.eq("dialect", dialect);
      const { data, error } = await query;
      if (error) return [];
      return usable(
        (data ?? []).map((row) => ({
          arabic: row.word_arabic,
          english: row.word_english,
          imageUrl: row.image_url,
          audioUrl: row.word_audio_url,
          dialect: row.dialect ?? dialect,
        })),
      );
    },
  });
}

export function useSavedPhrasePool(dialect: string, mixAll: boolean, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["quiz-pool", "my-phrases", user?.id, mixAll ? "all" : dialect],
    enabled: enabled && !!user,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<QuizPoolEntry[]> => {
      if (!user) return [];
      let query = supabase
        .from("user_phrases")
        .select("phrase_arabic, phrase_english, dialect")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(POOL_SIZE);
      if (!mixAll) query = query.eq("dialect", dialect);
      const { data, error } = await query;
      if (error) return [];
      return usable(
        (data ?? []).map((row) => ({
          arabic: row.phrase_arabic,
          english: row.phrase_english,
          dialect: row.dialect ?? dialect,
        })),
      );
    },
  });
}
