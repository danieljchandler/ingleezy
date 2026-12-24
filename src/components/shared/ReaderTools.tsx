import type { ReactNode } from "react";
import { ALargeSmall } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { nextReaderSize, saveReaderSize, useReaderSize } from "@/lib/readerSize";
import { cn } from "@/lib/utils";

/**
 * The row above a text being read: whether its Arabic shows, how big it is
 * set, and whatever else the page adds. The size is shared by every reader.
 */
export function ReaderTools({
  arabic,
  onArabic,
  children,
  className,
}: {
  arabic?: boolean;
  /** Without it there is no switch: the page reveals its Arabic another way. */
  onArabic?: (on: boolean) => void;
  children?: ReactNode;
  className?: string;
}) {
  const { size, name } = useReaderSize();
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border pb-2", className)}>
      {onArabic && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
          <Switch checked={!!arabic} onCheckedChange={onArabic} />
          أظهر العربية
        </label>
      )}
      {children}
      <button
        type="button"
        onClick={() => saveReaderSize(nextReaderSize(size))}
        aria-label={`حجم النص: ${name}`}
        className="ms-auto grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ALargeSmall className="h-6 w-6" aria-hidden />
      </button>
    </div>
  );
}
