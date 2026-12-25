import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DIALECT_MODULE_VALUES } from "@/config";
import { useDialect } from "@/contexts/DialectContext";
import { pickLessonClips } from "@/lib/lessonClips";
import type { ClipVideo } from "@/lib/wordClips";

/** The newest clips: each row carries a whole transcript. */
const CLIP_LIMIT = 60;

/** Published clips where somebody says something this lesson taught. Empty when there are none, or on a failed read. */
export function useLessonClips(taught: string[], enabled = true) {
  const { activeDialect } = useDialect();
  const { data } = useQuery({
    queryKey: ["lesson-clips", activeDialect],
    enabled,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("discover_videos")
        .select("id, title, platform, embed_url, source_url, thumbnail_url, cefr_level, difficulty, transcript_lines, vocabulary")
        .eq("published", true)
        // The bridged Arabic clips have no English to learn from.
        .eq("source", "native")
        .in("dialect", [...DIALECT_MODULE_VALUES[activeDialect]])
        .order("created_at", { ascending: false })
        .limit(CLIP_LIMIT);
      if (error) throw error;
      return (data ?? []) as ClipVideo[];
    },
  });
  return useMemo(() => pickLessonClips(data ?? [], taught), [data, taught]);
}
