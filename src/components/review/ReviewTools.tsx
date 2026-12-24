import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { MoreHorizontal, Sparkles, type LucideIcon } from "lucide-react";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { cn } from "@/lib/utils";

/** One tool under the card: an icon over its name. */
export function ReviewTool({
  icon: Icon,
  label,
  spin,
  className,
  ...props
}: { icon: LucideIcon; label: string; spin?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex min-h-14 min-w-16 flex-1 flex-col items-center justify-center gap-1 rounded-2xl text-[13px] leading-5 text-foreground transition-colors",
        "hover:bg-muted disabled:pointer-events-none disabled:opacity-40",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Icon className={cn("h-5 w-5", spin && "animate-spin")} aria-hidden />
      {label}
    </button>
  );
}

/**
 * The row of tools under a card: hear it, say it, ask, and a "more" that opens
 * the rest below the row.
 *
 * Asking hands the word over only once the card is turned. Before that the
 * assistant would be told the answer, and would tell it. "More" waits for the
 * same reason: its jingle and pictures give the word away.
 */
export function ReviewTools({
  arabic,
  english,
  revealed,
  children,
  more,
}: {
  arabic: string;
  english: string;
  revealed: boolean;
  /** ReviewTool buttons. */
  children?: ReactNode;
  /** What "more" opens; there is no "more" without it. */
  more?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { openChat } = useAiAssistant();

  return (
    <div>
      <div className="flex flex-wrap items-start justify-around">
        {children}
        <ReviewTool
          icon={Sparkles}
          label="اسأل"
          aria-label="اسأل الذكاء"
          onClick={() => openChat(revealed ? { arabic, english } : undefined)}
        />
        {more && (
          <ReviewTool
            icon={MoreHorizontal}
            label={open && revealed ? "أقل" : "المزيد"}
            aria-expanded={open && revealed}
            disabled={!revealed}
            aria-controls={panelId}
            onClick={() => setOpen((was) => !was)}
          />
        )}
      </div>
      {more && open && revealed && (
        <div id={panelId} className="space-y-2 pt-2 animate-in fade-in duration-200">
          {more}
        </div>
      )}
    </div>
  );
}

/** One row of the "more" panel. */
export function MoreAction({
  icon: Icon,
  children,
  spin,
  className,
  ...props
}: { icon: LucideIcon; spin?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex min-h-11 w-full items-center gap-3 rounded-2xl bg-card px-4 text-start text-sm font-medium text-foreground transition-colors hover:bg-muted",
        "disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0 text-muted-foreground", spin && "animate-spin")} aria-hidden />
      <span>{children}</span>
    </button>
  );
}
