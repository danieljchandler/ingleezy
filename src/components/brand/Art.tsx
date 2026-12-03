/**
 * The illustration set: six grainy 3D objects in firoza and gold, one per
 * thing the app does (a clip, a story, a conversation, the tutor, a streak,
 * a casual chat). Generated as one family so they sit together on a page;
 * the files live in public/art as 640px transparent WebP.
 *
 * Always decorative: the label beside an object says what it is, so the
 * image carries no alt text of its own.
 *
 * Currently renders nothing (see below).
 */
export type ArtName = "mic" | "bubbles" | "headphones" | "book" | "coffee" | "flame";

export function Art(_props: {
  name: ArtName;
  className?: string;
  /** Load straight away: for art in the first screen of a page. */
  eager?: boolean;
}) {
  // Retired with the 2026-12-03 rebrand ("Caption · Rec"): the teal and gold
  // objects belong to the old palette, and the new look leans on type,
  // caption chips and video instead. Every call site renders nothing until a
  // new set exists or the call sites are removed; the files stay in
  // public/art for now.
  return null;
}
