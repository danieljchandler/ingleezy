import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** A list on its way: rows the height of the ones that will replace them. */
export function RowsLoading({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="جارٍ التحميل" className={cn("space-y-3", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}
