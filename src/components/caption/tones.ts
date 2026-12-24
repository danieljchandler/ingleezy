/**
 * The three grounds the big blocks are set on. Every one is a pair of tokens,
 * so all three hold in both themes: red is the highlighter (graphite text on
 * it, never white), light is the primary pill turned into a block, and
 * graphite is the card.
 */
export type Tone = "red" | "light" | "graphite";

export const TONE_GROUND: Record<Tone, string> = {
  red: "bg-accent text-accent-foreground",
  light: "bg-primary text-primary-foreground",
  graphite: "bg-card text-foreground",
};

/** The smaller line under a title, at a contrast that passes on each ground. */
export const TONE_SUBTITLE: Record<Tone, string> = {
  red: "text-accent-foreground",
  light: "text-primary-foreground/80",
  graphite: "text-muted-foreground",
};

const CYCLE: readonly Tone[] = ["red", "graphite", "light"];

/** The tone for the nth block of a stack, so neighbours never match. */
export function toneAt(index: number): Tone {
  return CYCLE[index % CYCLE.length];
}
