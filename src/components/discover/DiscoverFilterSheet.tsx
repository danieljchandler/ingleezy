import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { arCount } from "@/lib/strings";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

export interface DiscoverFilters {
  dialect: string;
  difficulty: string;
  /** Only videos whose words the learner mostly knows. */
  justRight: boolean;
}

export interface FilterOption {
  value: string;
  label: string;
}

/** The number of videos, said the way Arabic counts. */
export const videoCount = (n: number) =>
  arCount(n, { one: "فيديو واحد", two: "فيديوهان", few: "فيديوهات", many: "فيديو" });

/**
 * Which videos to show, in one sheet. A choice applies at once, and the button
 * at the foot says how many videos it leaves.
 */
export function DiscoverFilterSheet({
  open,
  onOpenChange,
  filters,
  onFilters,
  homeDialect,
  dialects,
  difficulties,
  canJudge,
  matching,
  onShow,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: DiscoverFilters;
  onFilters: (next: DiscoverFilters) => void;
  /** The learner's own dialect, which "clear" goes back to. */
  homeDialect: string;
  dialects: readonly FilterOption[];
  difficulties: readonly FilterOption[];
  /** Whether enough words are saved to tell which videos suit the learner. */
  canJudge: boolean;
  /** How many videos the choices leave; undefined while that is loading. */
  matching?: number;
  onShow: () => void;
}) {
  const group = (name: string, options: readonly FilterOption[], value: string, pick: (value: string) => void) => (
    <div role="group" aria-label={name}>
      <p className="mb-2 text-[13px] font-medium text-muted-foreground" aria-hidden>
        {name}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => pick(option.value)}
            className={cn(
              "min-h-11 rounded-full px-4 text-sm font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              option.value === value ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="none"
        showClose={false}
        aria-describedby={undefined}
        className="inset-x-0 bottom-0 max-h-[88dvh] space-y-6 overflow-y-auto rounded-t-[30px] px-5 pb-0 pt-5 data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom lg:inset-x-auto lg:inset-y-0 lg:end-0 lg:max-h-none lg:w-[26rem] lg:rounded-none lg:px-8 lg:pt-8"
      >
        <div className="flex items-center justify-between">
          <SheetTitle className="font-semibold">تصفية</SheetTitle>
          <SheetClose
            aria-label="أغلق"
            className="-me-2 grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" aria-hidden />
          </SheetClose>
        </div>
        {group("اللهجة", dialects, filters.dialect, (dialect) => onFilters({ ...filters, dialect }))}
        {group("المستوى", difficulties, filters.difficulty, (difficulty) => onFilters({ ...filters, difficulty }))}
        {canJudge && (
          <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-border pt-4">
            <span>
              <span className="block text-[15px] font-semibold">مناسب لي تماماً</span>
              <span className="block text-[13px] leading-5 text-muted-foreground">فيديوهات تعرف معظم كلماتها</span>
            </span>
            <Switch
              aria-label="مناسب لي تماماً"
              checked={filters.justRight}
              onCheckedChange={(justRight) => onFilters({ ...filters, justRight })}
            />
          </label>
        )}
        <div className="sticky bottom-0 -mx-5 flex gap-3 bg-card px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 lg:-mx-8 lg:px-8">
          <Button
            variant="outline"
            onClick={() => onFilters({ dialect: homeDialect, difficulty: "All", justRight: false })}
          >
            امسح
          </Button>
          <Button className="flex-1" onClick={onShow}>
            {matching === undefined ? "اعرض الفيديوهات" : `اعرض ${videoCount(matching)}`}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
