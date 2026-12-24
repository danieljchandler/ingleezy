import { WifiOff } from "lucide-react";
import { arCount } from "@/lib/strings";

/**
 * Answers waiting for a connection. They are safe, and saying nothing would
 * read as a page that has stopped, or as answers that were lost.
 */
export const HeldWriteSign = ({ count }: { count?: number }) => (
  <p
    role="status"
    className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-muted px-3 py-2 text-[13px] font-medium leading-5 text-foreground"
  >
    <WifiOff className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
    {count
      ? `${arCount(count, { one: "إجابة واحدة محفوظة", two: "إجابتان محفوظتان", few: "إجابات محفوظة", many: "إجابة محفوظة" })} على جهازك، وتُرسل عند عودة الاتصال`
      : "سيتم الحفظ عند عودة الاتصال"}
  </p>
);
