import { BookmarkPlus, Check, Loader2 } from "lucide-react";

/** Keep the whole line as a phrase to review. A saved line says so rather than saving twice. */
export function SaveLineButton({ saved, saving, onSave }: { saved: boolean; saving: boolean; onSave: () => void }) {
  const Icon = saving ? Loader2 : saved ? Check : BookmarkPlus;
  return (
    <button
      type="button"
      onClick={onSave}
      disabled={saving || saved}
      className="flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-sm text-foreground transition-colors hover:bg-muted/70 disabled:text-muted-foreground coarse:min-h-11"
    >
      <Icon className={saving ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
      {saved ? "السطر محفوظ" : "احفظ السطر"}
    </button>
  );
}
