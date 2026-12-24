import { ReactNode } from "react";
import { X } from "lucide-react";
import { bottomBarFlag } from "@/lib/mountFlag";
import { cn } from "@/lib/utils";

interface SessionFrameProps {
  /** Leaves the session. Always offered: escaping should never need the OS back button. */
  onExit: () => void;
  /** 1-based position in the queue. */
  position: number;
  /** Items in the queue. A total of 0 hides the bar rather than dividing by it. */
  total: number;
  /** Missed items that will come round again. Without them the bar reads full while questions keep coming. */
  retrying?: number;
  /** Top-end slot: one small thing, or the session's one menu button. Not a toolbar. */
  trailing?: ReactNode;
  /** A line under the bar: deck name, how many are left. */
  meta?: ReactNode;
  /** Something that must stay in sight under the header, such as answers held offline. */
  status?: ReactNode;
  /** The card. Vertically centred in whatever room is left. */
  children: ReactNode;
  /** The bottom slot: exactly one primary control. */
  action?: ReactNode;
  /**
   * Replaces `action` when an answer has been judged. It takes the same space
   * on purpose — see SessionFeedback.
   */
  feedback?: ReactNode;
  /**
   * Fill the window exactly (inside a compact AppShell with no dock), so the
   * card takes all the room there is. From `lg` nothing scrolls but the panes
   * inside; on a phone long content still can.
   */
  fill?: boolean;
  className?: string;
}

const FILL = cn(
  "min-h-[calc(100dvh-2.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]",
  "sm:min-h-[calc(100dvh-3rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]",
  "lg:h-[calc(100dvh-3rem)] lg:min-h-0",
);

/**
 * The frame every session screen shares: review, quiz, drills, games,
 * pronunciation.
 *
 * Three parts, and only the middle one differs between screens — so a learner
 * moving from a quiz to a pronunciation drill does not have to re-learn where
 * anything is.
 *
 * 1. One line at the top: the way out, a thin bar with the count under it,
 *    and one trailing slot. Settings that are changed once a week do not get
 *    a row of their own above a card that is read every few seconds.
 * 2. The content, with all the room that is left.
 * 3. One action, at the bottom, where a thumb already is.
 *
 * The bottom slot holds `feedback` when there is a verdict and `action`
 * otherwise. They never both show: one action at a time is the whole point.
 */
export function SessionFrame({
  onExit,
  position,
  total,
  retrying = 0,
  trailing,
  meta,
  status,
  children,
  action,
  feedback,
  fill = false,
  className,
}: SessionFrameProps) {
  bottomBarFlag.useRaise(fill);
  const length = total + Math.max(0, retrying);
  const percent = total > 0 ? Math.min(100, Math.max(0, (position / length) * 100)) : 0;

  return (
    <div className={cn("flex flex-col", fill ? FILL : "min-h-[calc(100dvh-5rem)]", className)}>
      <header className="flex-shrink-0 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExit}
            aria-label="إغلاق الجلسة"
            className="-ms-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            {total > 0 && (
              <div
                className="h-1.5 overflow-hidden rounded-full bg-foreground/15"
                role="progressbar"
                aria-valuenow={position}
                aria-valuemin={0}
                aria-valuemax={length}
                aria-label="تقدّمك في الجلسة"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-500 ease-lahja motion-reduce:transition-none"
                  style={{ width: `${percent}%` }}
                />
              </div>
            )}
            {meta && <p className="mt-1.5 truncate text-[13px] leading-5 text-muted-foreground">{meta}</p>}
          </div>
          {trailing && <div className="flex flex-shrink-0 items-center">{trailing}</div>}
        </div>
        {status}
      </header>

      <div className={cn("flex min-h-0 flex-grow flex-col", !fill && "justify-center py-4")}>{children}</div>

      {(feedback || action) && (
        <div className="flex-shrink-0 pb-2 pt-4">{feedback ?? action}</div>
      )}
    </div>
  );
}
