import { useMemo } from "react";
import { useIsFetching, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DIALECT_MODULE_VALUES } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "./useAuth";
import { useUserLevel } from "./useUserLevel";
import { pickClipWords, type ClipVideo } from "@/lib/wordClips";

/** The newest clips are plenty to pick eight words from, and each row carries a whole transcript. */
const CLIP_LIMIT = 40;
const SAVED_PAGE = 1000;

/**
 * The words to teach from published clips (src/lib/wordClips.ts), without the
 * ones already saved.
 *
 * One query for both reads and never invalidated by a save, so the words on
 * screen do not change under a learner who is half way through them.
 */
export function useWordClips() {
  const { user } = useAuth();
  const { activeDialect } = useDialect();
  const { placementLevel } = useUserLevel();

  const query = useQuery({
    queryKey: ["word-clips", user?.id, activeDialect],
    enabled: !!user,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // Coming back is a new round: the words just saved must not be in it.
    gcTime: 0,
    queryFn: async () => {
      const clips = supabase
        .from("discover_videos")
        .select(
          "id, title, platform, embed_url, source_url, thumbnail_url, cefr_level, difficulty, transcript_lines, vocabulary",
        )
        .eq("published", true)
        // The bridged Arabic clips have no English to learn from.
        .eq("source", "native")
        .in("dialect", [...DIALECT_MODULE_VALUES[activeDialect]])
        .order("created_at", { ascending: false })
        .limit(CLIP_LIMIT);

      const savedWords: string[] = [];
      const readSaved = async () => {
        for (let from = 0; ; from += SAVED_PAGE) {
          const { data, error } = await supabase
            .from("user_vocabulary")
            .select("word_english")
            .eq("user_id", user!.id)
            .order("id")
            .range(from, from + SAVED_PAGE - 1);
          if (error) throw error;
          savedWords.push(...(data ?? []).map((row) => row.word_english));
          if ((data ?? []).length < SAVED_PAGE) return;
        }
      };

      const [{ data, error }] = await Promise.all([clips, readSaved()]);
      if (error) throw error;
      return { videos: (data ?? []) as ClipVideo[], savedWords };
    },
  });

  const levelPending = useIsFetching({ queryKey: ["user-level"] }) > 0;
  const { data, dataUpdatedAt, isError, isFetching, refetch } = query;

  const words = useMemo(() => {
    // YouTube plays in the page; the rest needs its sound fetched first.
    const videos = [...(data?.videos ?? [])].sort(
      (a, b) => Number(b.platform === "youtube") - Number(a.platform === "youtube"),
    );
    return pickClipWords(videos, { savedWords: data?.savedWords, level: placementLevel });
  }, [data, placementLevel]);
  const videos = useMemo(() => new Map((data?.videos ?? []).map((v) => [v.id, v])), [data]);

  return {
    words,
    videos,
    /** Changes with each reading of the library: one round of words. */
    round: dataUpdatedAt,
    isLoading: !isError && (!data || levelPending),
    isError: isError && !data,
    isFetching,
    refetch,
  };
}
