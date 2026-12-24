import type { ReactNode } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ReviewStageProps {
  /** The panel the question stands on. It takes the room nothing else needs. */
  card: ReactNode;
  /** Under the card on a phone: the tool row, or a question's options. */
  tools?: ReactNode;
  /** What belongs to the card but not on it: a saved moment, related words. */
  details?: ReactNode;
  /** The bar at the bottom: reveal, the ratings, or continue. */
  action?: ReactNode;
  className?: string;
}

/**
 * One card and its controls, laid out for the window it is in.
 *
 * On a phone it is a column. The card grows into the free space and gives it
 * back when something opens under it, and the bar at the bottom stays put, on
 * its own ground, so nothing ever covers a rating. From `lg` the card stands
 * beside a panel holding everything else, because a phone column in the middle
 * of a wide window wastes most of it.
 */
export function ReviewStage({ card, tools, details, action, className }: ReviewStageProps) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col gap-3",
        "lg:grid lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_23rem] lg:grid-rows-[minmax(0,1fr)_auto] lg:gap-x-6 lg:gap-y-4",
        className,
      )}
    >
      {/* Basis, not min-height: content taller than it still pushes the card open. */}
      <div className="flex flex-[1_0_14rem] flex-col lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:overflow-y-auto">
        {card}
      </div>
      {/* One pane from lg: an opened "more" scrolls here instead of pushing the ratings off the window. */}
      <div className="flex flex-col gap-3 lg:col-start-2 lg:row-start-1 lg:min-h-0 lg:overflow-y-auto">
        {tools && <div>{tools}</div>}
        {details && <div className="space-y-3 empty:hidden">{details}</div>}
      </div>
      {action && (
        <div className="sticky bottom-0 z-10 -mx-1 bg-background px-1 pb-1 pt-1 lg:static lg:col-start-2 lg:row-start-2">
          {action}
        </div>
      )}
    </div>
  );
}

/** Turns the card. It stands where the ratings will, so there is nothing to rate before the answer. */
export const RevealButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <Button onClick={onClick} className="h-16 w-full gap-2 rounded-[22px] text-base">
    <Eye className="h-5 w-5" aria-hidden />
    {children}
  </Button>
);
