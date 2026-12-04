import { WifiOff } from "lucide-react";

/**
 * Shown on the saved decks when a mutation is paused offline.
 */
export const HeldWriteSign = () => (
  <div
    role="status"
    className="mx-auto mb-3 flex w-fit items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400"
  >
    <WifiOff className="h-3.5 w-3.5" />
    سيتم الحفظ عند عودة الاتصال
  </div>
);
