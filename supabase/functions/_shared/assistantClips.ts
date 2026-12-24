// Finding a published clip about something, for the assistant's clip cards.
//
// The model only says what to look for. Every id and title a card carries comes
// from a row read here, so it cannot send the learner to a clip that does not
// exist. Never throws: a search that fails is a reply without a clip card.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { rankClips, type ClipRow, type FoundClip } from "./assistantClipsCore.ts";

/** Newest clips scored on their titles and word lists. */
const LISTED = 200;
/** Newest clips whose whole transcript is read when the titles found nothing. */
const TRANSCRIPTS = 40;

export async function findClips(query: string): Promise<FoundClip[]> {
  if (!query.trim()) return [];
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const read = async (columns: string, limit: number): Promise<ClipRow[]> => {
      const { data, error } = await db
        .from("discover_videos")
        .select(columns)
        .eq("published", true)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return (Array.isArray(data) ? data : []) as unknown as ClipRow[];
    };
    const listed = rankClips(query, await read("id, title, title_arabic, cefr_level, vocabulary", LISTED));
    if (listed.length) return listed;
    return rankClips(query, await read("id, title, title_arabic, cefr_level, transcript_lines", TRANSCRIPTS));
  } catch (err) {
    console.warn("[assistantClips] search failed", err);
    return [];
  }
}
