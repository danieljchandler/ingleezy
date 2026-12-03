/**
 * TrailMarker — the learner's current spot on the English Sounds trail: the
 * brand's red, bobbing gently over the stop. It replaced a camel,
 * part of a desert scene the brand has dropped (no heritage motifs).
 */
export function TrailMarker({ size = 18 }: { size?: number }) {
  return (
    <div
      className="animate-marker-bob inline-flex"
      style={{ width: size, height: size }}
      role="img"
      aria-label="أنت هنا"
      title="أنت هنا"
    >
      <span
        className="block h-full w-full rounded-full bg-accent shadow-[0_4px_10px_-2px_rgba(255,45,61,0.5)]"
      />
    </div>
  );
}
