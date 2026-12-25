/**
 * Shown while the tutor is composing a reply: three small blocks that fade in
 * turn. A spinner says the software is busy; this says someone is about to
 * speak. Still for a learner who asked for less motion.
 */
export function ThinkingBubble() {
  return (
    <span role="status" aria-label="المعلّم يفكّر" className="inline-flex h-6 items-center gap-1.5">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden
          className="block h-2 w-4 animate-pulse rounded-sm bg-muted-foreground motion-reduce:animate-none"
          style={{ animationDelay: `${i * 220}ms` }}
        />
      ))}
    </span>
  );
}
