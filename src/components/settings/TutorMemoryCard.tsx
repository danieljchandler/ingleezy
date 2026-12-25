import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { DIALECT_LABELS, type Dialect } from "@/config";
import { useTutorMemory } from "@/hooks/useTutorMemory";
import { SettingDisclosure } from "./SettingsGroup";

/**
 * What the tutor remembers about the learner, and the way to erase it.
 *
 * The notes are a record of someone's own confusions, kept about them, so they
 * can read all of it and delete any of it without asking anyone.
 */
export function TutorMemoryCard() {
  const { memories, isLoading, isError, refetch, clear, isClearing } = useTutorMemory();
  const [asking, setAsking] = useState<Dialect | null>(null);

  const forget = async (dialect: Dialect) => {
    try {
      await clear(dialect);
      toast.success("نسي المعلّم ما كان يعرفه عنك.");
    } catch {
      toast.error("تعذّر حذف الملاحظات. حاول بعد لحظات.");
    }
  };

  const value = isLoading ? "…" : isError ? "تعذّر التحميل" : memories.length > 0 ? "لديه ملاحظات" : "لا شيء بعد";

  return (
    <SettingDisclosure
      title="ما يتذكّره المعلّم عنك"
      value={value}
      help="بعد محادثاتك يكتب المعلّم ملاحظات قصيرة عن طريقة تعلّمك، ليشرح لك بما يناسبك في المرة القادمة."
    >
      {isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm leading-6">
          <span>تعذّر تحميل الملاحظات.</span>
          <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>حاول مرة أخرى</Button>
        </div>
      ) : isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="جارٍ التحميل" />
      ) : memories.length === 0 ? (
        <p className="text-sm leading-6">لا ملاحظات بعد. ستظهر هنا بعد بضع محادثات، ويمكنك حذفها متى شئت.</p>
      ) : (
        memories.map((memory) => (
          <div key={memory.dialect} className="space-y-2 border-t border-border pt-3 first-of-type:border-t-0 first-of-type:pt-0">
            {/* The learner has one memory per dialect; name it only when there are several. */}
            {memories.length > 1 && <h4 className="font-sans text-sm font-semibold">{DIALECT_LABELS[memory.dialect]}</h4>}
            <p data-no-translate dir="auto" className="whitespace-pre-line text-sm leading-7">{memory.summary}</p>
            {memory.openQuestions.length > 0 && (
              <div className="text-sm leading-7">
                <p className="font-semibold">أسئلة لم تُحسم بعد</p>
                <ul data-no-translate className="list-disc ps-5">
                  {memory.openQuestions.map((question) => (
                    <li key={question} dir="auto">{question}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                آخر تحديث <bdi>{memory.updatedAt.slice(0, 10)}</bdi>
              </span>
              <Button variant="outline" className="min-h-11" disabled={isClearing} onClick={() => setAsking(memory.dialect)}>
                {isClearing ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الحذف" /> : "احذف الملاحظات"}
              </Button>
            </div>
          </div>
        ))
      )}

      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>أتحذف ملاحظات المعلّم؟</AlertDialogTitle>
            <AlertDialogDescription>
              سيبدأ المعلّم معك من جديد دون أن يعرف ما يصعب عليك. كلماتك وتقدّمك لا يتأثران.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>أبقِها</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (asking) void forget(asking);
              }}
            >
              احذفها
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingDisclosure>
  );
}
