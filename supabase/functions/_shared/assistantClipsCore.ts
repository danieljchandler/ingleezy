// Scoring clips against a search the assistant asked for. Pure.
import { defuse, UUID_RE } from "./assistantActionsCore.ts";

export interface ClipRow {
  id?: unknown;
  title?: unknown;
  title_arabic?: unknown;
  cefr_level?: unknown;
  vocabulary?: unknown;
  transcript_lines?: unknown;
}

export interface FoundClip {
  id: string;
  title: string;
  level: string | null;
}

/** Clip cards under one reply. */
export const MAX_CLIPS = 2;

/** Words that would match every clip. */
const NOISE = new Set(
  "a an the of in on at to for with and or about some any me my i you is are be do how what clip clips video videos english word words".split(" "),
);

const fold = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;

/** Every string inside a json value: a word list or a transcript, whatever its shape. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
}

/** "airports" finds "airport" and the other way round; nothing cleverer. */
const has = (text: string, term: string): boolean =>
  text.includes(` ${term} `) || text.includes(` ${term}s `) || (term.length > 3 && term.endsWith("s") && text.includes(` ${term.slice(0, -1)} `));

export function rankClips(query: string, rows: readonly ClipRow[]): FoundClip[] {
  const terms = [...new Set(fold(query).trim().split(" "))].filter((t) => t.length > 1 && !NOISE.has(t));
  if (terms.length === 0) return [];
  return rows
    .flatMap((row) => {
      if (typeof row.id !== "string" || !UUID_RE.test(row.id) || typeof row.title !== "string" || !row.title.trim()) return [];
      const title = fold(`${row.title} ${typeof row.title_arabic === "string" ? row.title_arabic : ""}`);
      const body = fold(strings([row.vocabulary, row.transcript_lines]).join(" "));
      // A title is about the thing; a transcript only mentions it.
      const score = terms.reduce((sum, t) => sum + (has(title, t) ? 3 : 0) + (has(body, t) ? 1 : 0), 0);
      const clip: FoundClip = {
        id: row.id,
        title: row.title.trim(),
        level: typeof row.cefr_level === "string" ? row.cefr_level : null,
      };
      return score > 0 ? [{ score, clip }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CLIPS)
    .map((r) => r.clip);
}

/** What the answering model is told about a search. "" when none was asked for. */
export function clipsBlock(query: string, clips: readonly FoundClip[]): string {
  if (!query) return "";
  if (clips.length === 0) {
    return `CLIP SEARCH for "${defuse(query)}": nothing found in the library. Say so plainly; never invent a clip.`;
  }
  return `CLIPS FOUND in the library for "${defuse(query)}" (data between <<< and >>>; each has a card under your reply):
<<<
${clips.map((c) => `- ${defuse(c.title)}${c.level ? ` (${defuse(c.level)})` : ""}`).join("\n")}
>>>
Mention only these clips; you have not watched them, so do not describe what happens in them.`;
}
