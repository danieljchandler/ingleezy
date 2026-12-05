import { BookOpen, Coffee, Flame, Headphones, MessagesSquare, Mic, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The spot illustration, one per thing the app does (a clip, a story, a
 * conversation, the tutor, a streak, a casual chat).
 *
 * Brand "Caption · Rec" (2026-12-03): the grainy teal-and-gold 3D objects are
 * gone. In their place is the brand's own gesture, a tilted red highlight
 * block, the same one that holds "eezy" in the wordmark and the alef in the
 * app icon, with a line icon in graphite on it. The box the caller sizes
 * (className: h-*, w-*, position) is kept; the tile sits centred inside it.
 *
 * Always decorative: the label beside it says what it is.
 */
export type ArtName = "mic" | "bubbles" | "headphones" | "book" | "coffee" | "flame";

const ICONS: Record<ArtName, LucideIcon> = {
  mic: Mic,
  bubbles: MessagesSquare,
  headphones: Headphones,
  book: BookOpen,
  coffee: Coffee,
  flame: Flame,
};

export function Art({
  name,
  className,
}: {
  name: ArtName;
  className?: string;
  /** Kept for call sites from the image era; the tile has nothing to load. */
  eager?: boolean;
}) {
  const Icon = ICONS[name];
  return (
    <span aria-hidden className={cn("inline-grid shrink-0 select-none place-items-center", className)}>
      <span className="grid aspect-square w-[70%] -rotate-3 place-items-center rounded-[24%] bg-accent text-accent-foreground">
        <Icon className="h-1/2 w-1/2" strokeWidth={2.25} />
      </span>
    </span>
  );
}
