import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { arCount } from "@/lib/strings";
import { PAGE_HINTS } from "@/lib/pageHints";
import { shortDay } from "@/lib/shortDay";
import { dialectName } from "@/lib/watch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const LINES = { one: "جملة واحدة", two: "جملتان", few: "جمل", many: "جملة" };
const WORDS = { one: "كلمة واحدة", two: "كلمتان", few: "كلمات", many: "كلمة" };
const NOTES = { one: "ملاحظة واحدة", two: "ملاحظتان", few: "ملاحظات", many: "ملاحظة" };

type SavedRow = {
  id: string;
  title: string;
  created_at: string;
  raw_transcript_arabic: string;
  vocabulary: any;
  grammar_points: any;
  lines: any;
  dialect: string | null;
  engines_used: { asr?: string[]; translation?: string[]; analysis?: string } | null;
};

export default function MyTranscriptions() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { activeDialect } = useDialect();
  const [rows, setRows] = useState<SavedRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate("/auth?redirect=/my-transcriptions");
      return;
    }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading]);

  async function load() {
    if (!user) return;
    setLoading(true);
    setFailed(false);
    const { data, error } = await supabase
      .from("saved_transcriptions")
      .select("id,title,created_at,raw_transcript_arabic,vocabulary,grammar_points,lines,dialect,engines_used")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) {
      console.warn("Could not load saved transcriptions", error);
      setFailed(true);
    } else {
      setRows((data ?? []) as SavedRow[]);
    }
    setLoading(false);
  }

  const visibleRows = useMemo(() => {
    if (!rows) return rows;
    if (showAll) return rows;
    return rows.filter((r) => (r.dialect ?? null) === activeDialect || r.dialect == null);
  }, [rows, showAll, activeDialect]);

  async function handleDelete(id: string) {
    const { error } = await supabase.from("saved_transcriptions").delete().eq("id", id);
    if (error) {
      console.warn("Could not delete the transcription", error);
      toast.error("تعذّر الحذف");
      return;
    }
    setRows((prev) => prev?.filter((r) => r.id !== id) ?? null);
    toast.success("حُذف التفريغ");
  }

  const nothingSaved = !rows || rows.length === 0;

  return (
    <AppShell>
      <PageHeader
        title="نصوصي المفرّغة"
        word="Transcripts"
        wordArabic="نصوص"
        section="مراجعة"
        hint={PAGE_HINTS["my-transcriptions"]}
        subtitle="كل ما حفظته من أداة التفريغ."
        action={
          !failed && !nothingSaved && (
            <Button variant="outline" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)}>
              {showAll ? "كل اللهجات" : dialectName(activeDialect)}
            </Button>
          )
        }
      />

      {loading ? (
        <RowsLoading />
      ) : failed ? (
        <LoadFailed title="تعذّر تحميل التفريغات" onRetry={() => void load()} />
      ) : visibleRows?.length === 0 ? (
        <EmptyState
          title={nothingSaved ? "لا تفريغات محفوظة بعد." : `لا تفريغات محفوظة بلهجتك (${dialectName(activeDialect)}).`}
          body={nothingSaved ? "فرّغ تسجيلاً واحفظه لتجده هنا." : undefined}
          action={
            nothingSaved ? (
              <Button onClick={() => navigate("/transcribe")}>اذهب إلى التفريغ</Button>
            ) : (
              <Button onClick={() => setShowAll(true)}>اعرض كل اللهجات</Button>
            )
          }
        />
      ) : (
        <ul className="border-t border-foreground/70">
          {visibleRows?.map((r) => {
            const lineCount = Array.isArray(r.lines) ? r.lines.length : 0;
            const vocabCount = Array.isArray(r.vocabulary) ? r.vocabulary.length : 0;
            const grammarCount = Array.isArray(r.grammar_points) ? r.grammar_points.length : 0;
            const engines = [...(r.engines_used?.asr ?? []), ...(r.engines_used?.translation ?? [])];
            return (
              <li key={r.id} className="border-b border-border py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 data-no-translate dir="auto" className="min-w-0 font-sans text-[17px] font-semibold leading-7 [overflow-wrap:anywhere]">
                    {r.title}
                  </h2>
                  <span className="shrink-0 text-[13px] leading-5 text-muted-foreground">{shortDay(r.created_at)}</span>
                </div>
                <p data-no-translate dir="auto" className="mt-1 line-clamp-2 text-[15px] leading-7 text-muted-foreground">
                  {r.raw_transcript_arabic || "—"}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-3 text-[13px] leading-6 text-muted-foreground">
                  {r.dialect && <span>{dialectName(r.dialect)}</span>}
                  <span>{arCount(lineCount, LINES)}</span>
                  <span>{arCount(vocabCount, WORDS)}</span>
                  <span>{arCount(grammarCount, NOTES)}</span>
                </p>
                {engines.length > 0 && (
                  <p dir="ltr" data-no-translate className="text-end text-xs leading-5 text-muted-foreground">
                    {engines.map((e) => <span key={e} className="ms-2">{e}</span>)}
                  </p>
                )}
                <div className="mt-2 flex items-center gap-2">
                  <Button size="sm" onClick={() => navigate(`/transcribe?saved=${r.id}`)}>افتح</Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="icon" variant="ghost" aria-label="احذف التفريغ">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>أتريد حذف هذا التفريغ؟</AlertDialogTitle>
                        <AlertDialogDescription>
                          {`سيُحذف «${r.title}» نهائياً. لا يمكن التراجع عن هذا.`}
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>إلغاء</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDelete(r.id)}>احذف</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
