import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { MessageSquarePlus, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { feedbackInMenuFlag, openFeedback } from "@/components/feedback/openFeedback";
import { ReviewStyleSwitch } from "@/components/review/ReviewStyleSwitch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBetaTester } from "@/hooks/useBetaTester";
import { NEW_CAP_OPTIONS, formatCap, type NewCapValue } from "@/hooks/useNewCardCap";
import { arCount } from "@/lib/strings";
import { cn } from "@/lib/utils";

export function MenuAction({
  icon: Icon,
  children,
  spin,
  ...props
}: { icon: LucideIcon; spin?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-start text-sm font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted"
    >
      <Icon className={cn("h-4 w-4 shrink-0", spin && "animate-spin")} aria-hidden />
      <span>{children}</span>
    </button>
  );
}

/** How many unseen cards a session may bring in. Nothing else in the app sets it. */
export function NewCardCapPicker({ value, onChange }: { value: number; onChange: (cap: NewCapValue) => void }) {
  return (
    <div className="px-3 py-2">
      <p className="mb-2 text-[13px] text-muted-foreground">بطاقات جديدة لكل جلسة</p>
      <div role="radiogroup" aria-label="بطاقات جديدة لكل جلسة" className="flex gap-1">
        {NEW_CAP_OPTIONS.map((cap) => (
          <button
            key={cap}
            type="button"
            role="radio"
            aria-checked={value === cap}
            aria-label={cap >= 999 ? "بلا حد" : String(cap)}
            onClick={() => onChange(cap)}
            className={cn(
              "h-11 min-w-11 flex-1 rounded-xl text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === cap ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-border",
            )}
          >
            {formatCap(cap)}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The session's one menu button. It holds what a learner changes once a week
 * (style, new cards, mixing) and what they need once in a while (undo), which
 * used to crowd the header above every card.
 */
export function ReviewMenu({
  answered,
  children,
}: {
  /** Cards answered in this visit. */
  answered: number;
  /** This deck's own rows. A press on a MenuAction closes the menu. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { isBetaTester } = useBetaTester();
  feedbackInMenuFlag.useRaise();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label="خيارات المراجعة"
        className="-me-2 grid h-11 w-11 place-items-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
      >
        <SlidersHorizontal className="h-5 w-5" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[19rem] space-y-1 p-2" aria-label="خيارات المراجعة">
        <ReviewStyleSwitch className="flex w-full" />
        <div
          onClick={(event) => {
            const button = (event.target as HTMLElement).closest("button");
            if (button && button.getAttribute("role") !== "radio") setOpen(false);
          }}
        >
          {children}
          {isBetaTester && (
            <MenuAction icon={MessageSquarePlus} onClick={openFeedback}>
              أرسل ملاحظة
            </MenuAction>
          )}
        </div>
        {answered > 0 && (
          <p className="border-t border-border px-3 pb-1 pt-3 text-[13px] text-muted-foreground">
            {`أجبت عن ${arCount(answered, { one: "بطاقة واحدة", two: "بطاقتين", few: "بطاقات", many: "بطاقة" })} في هذه الجلسة`}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
