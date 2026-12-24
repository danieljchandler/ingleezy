import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/EmptyState";
import { IconBack } from "@/components/shared/DirectionalIcon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DIALECT_LABELS, dialectModuleOf } from "@/config";
import { useSavedTranslations, type SavedTranslation } from "@/hooks/useSavedTranslations";
import { shortDay } from "@/lib/shortDay";
import { arCount } from "@/lib/strings";
import { SentenceBreakdown } from "./SentenceBreakdown";

const sentenceCount = (n: number) =>
  arCount(n, { one: "جملة واحدة", two: "جملتان", few: "جمل", many: "جملة" });

/** Saved translations, as the Ask page's Saved tab: the list, and one opened back up. */
const SavedMode = () => {
  const { items, loading, error, refresh, remove } = useSavedTranslations();
  const [active, setActive] = useState<SavedTranslation | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const confirmDelete = async () => {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (!id) return;
    setDeletingId(id);
    try {
      await remove(id);
      toast.success("حُذفت");
    } catch {
      toast.error("تعذّر الحذف");
    } finally {
      setDeletingId(null);
    }
  };

  if (active) {
    return (
      <section>
        <Button variant="ghost" className="-ms-3 mb-2" onClick={() => setActive(null)}>
          <IconBack /> رجوع
        </Button>
        <div className="flex justify-between gap-3 border-t border-foreground/70 pt-2 text-xs leading-5 text-muted-foreground">
          <span>{shortDay(active.created_at)}</span>
          {active.detected_dialect && <span>{`الشرح بال${DIALECT_LABELS[dialectModuleOf(active.detected_dialect)]}`}</span>}
        </div>
        <SentenceBreakdown sentences={active.sentences} />
      </section>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div role="status" aria-label="جارٍ التحميل" className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  }
  if (error) {
    return (
      <EmptyState
        variant="inline"
        title="تعذّر تحميل ترجماتك"
        body="تحقّق من اتصالك ثم أعد المحاولة."
        action={
          <Button variant="outline" onClick={() => void refresh()}>
            أعد المحاولة
          </Button>
        }
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        variant="inline"
        title="لم تحفظ أي ترجمة بعد"
        body="احفظ ترجمة نص إنجليزي وستجدها هنا لتقرأها متى شئت."
        action={
          <Button asChild>
            <Link to="/translate">ترجم شيئاً</Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <ul className="border-t border-border">
        {items.map((it) => (
          <li key={it.id} className="flex items-center border-b border-border">
            <button
              type="button"
              onClick={() => setActive(it)}
              className="min-h-[68px] min-w-0 flex-1 rounded-lg px-1 py-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span data-no-translate dir="auto" className="block truncate text-start font-english text-[15px] font-semibold leading-6">
                {it.title || it.source_text.slice(0, 60)}
              </span>
              <span className="flex gap-3 text-xs leading-5 text-muted-foreground">
                <span>{shortDay(it.created_at)}</span>
                <span>{sentenceCount(it.sentences.length)}</span>
                {it.detected_dialect && <span>{DIALECT_LABELS[dialectModuleOf(it.detected_dialect)]}</span>}
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 text-muted-foreground"
              onClick={() => setPendingDeleteId(it.id)}
              disabled={deletingId === it.id}
              aria-label="احذف الترجمة المحفوظة"
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>

      <AlertDialog open={!!pendingDeleteId} onOpenChange={(open) => !open && setPendingDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>هل تريد حذف هذه الترجمة؟</AlertDialogTitle>
            <AlertDialogDescription>لا يمكن التراجع عن ذلك.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void confirmDelete()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              احذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default SavedMode;
