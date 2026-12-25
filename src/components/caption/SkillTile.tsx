import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { WordArt } from "./WordArt";
import { TONE_GROUND, type Tone } from "./tones";

/** The 2×2 skill grid's grounds, laid out so no two neighbours match. */
const TILE_TONES: readonly Tone[] = ["red", "graphite", "graphite", "light"];

/** One of the four skills on the Learn page: a square of colour with its English name as the picture. */
export function SkillTile({
  to,
  label,
  word,
  index,
}: {
  to: string;
  label: string;
  word: string;
  /** Position in the grid, 0-based: sets the ground. */
  index: number;
}) {
  return (
    <Link
      to={to}
      className={cn(
        "flex aspect-[4/3.2] flex-col justify-between overflow-hidden rounded-3xl p-4 no-underline lg:aspect-[4/2.6]",
        "transition-transform active:scale-[0.98]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        TONE_GROUND[TILE_TONES[index % TILE_TONES.length]],
      )}
    >
      <span className="block w-full [container-type:inline-size]">
        <WordArt word={word} arabic={label} max={3.5} className="text-end" />
      </span>
      <span className="text-lg font-semibold leading-7">{label}</span>
    </Link>
  );
}
