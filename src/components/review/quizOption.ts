import { cn } from "@/lib/utils";

/**
 * The look of one answer button. Before the answer they all match; after it
 * the right one is green, a wrong pick is amber, and the rest step back. The
 * caller adds the tick or the cross, so colour is never the only sign.
 */
export function quizOptionClass(state: { answered: boolean; isAnswer: boolean; isPicked: boolean }): string {
  const { answered, isAnswer, isPicked } = state;
  return cn(
    "rounded-2xl bg-card text-foreground transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    !answered && "hover:bg-muted active:bg-muted",
    answered && isAnswer && "bg-success text-success-foreground",
    answered && isPicked && !isAnswer && "bg-destructive text-destructive-foreground",
    answered && !isAnswer && !isPicked && "opacity-50",
  );
}
