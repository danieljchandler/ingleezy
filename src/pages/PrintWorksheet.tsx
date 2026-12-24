import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Printer, RefreshCw } from "lucide-react";
import { LoadError } from "@/components/discover/LoadError";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { Button } from "@/components/ui/button";
import { WorksheetSheet } from "@/components/worksheet/WorksheetSheet";
import { useUserVocabulary, type UserVocabularyWord } from "@/hooks/useUserVocabulary";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";
import { buildWorksheet, pickForWorksheet, type WorksheetPick } from "@/lib/worksheet";

const PICKS: ReadonlyArray<{ id: WorksheetPick; label: string }> = [
  { id: "hard", label: "الأصعب عليّ" },
  { id: "recent", label: "الأحدث" },
];

/**
 * A worksheet from the learner's saved words, for paper. The browser's own
 * print dialog prints it or saves it as a PDF; nothing is sent anywhere.
 *
 * No app frame around it: whatever is on this page and not `ws-screen` ends up
 * on the paper.
 */
const PrintWorksheet = () => {
  const { data: words, isLoading, isError, isFetching, refetch } = useUserVocabulary();
  return (
    <div className="min-h-[100dvh] bg-background px-4 pb-10 print:min-h-0 print:p-0">
      <div className="ws-screen mx-auto max-w-[210mm] pt-4">
        <PageHeader
          section={
            <Link to="/my-words" className="inline-flex min-h-11 items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
              <ChevronBack className="h-3.5 w-3.5" aria-hidden />
              كلماتي
            </Link>
          }
          title="ورقة تدريب"
          word="Worksheet"
          hint={PAGE_HINTS["worksheet"]}
        />
      </div>
      {isLoading ? (
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">نجهّز ورقتك…</span>
        </div>
      ) : isError ? (
        <LoadError title="تعذّر تحميل كلماتك" onRetry={() => void refetch()} retrying={isFetching} />
      ) : (
        <WorksheetMaker words={words ?? []} />
      )}
    </div>
  );
};

function WorksheetMaker({ words }: { words: UserVocabularyWord[] }) {
  const navigate = useNavigate();
  const [pick, setPick] = useState<WorksheetPick>("hard");
  const [turn, setTurn] = useState(0);
  // Kept as first read, so a refetch while it is being printed changes nothing.
  const [list] = useState(words);
  const sheet = useMemo(() => buildWorksheet(pickForWorksheet(list, pick, turn), turn + 1), [list, pick, turn]);

  if (!sheet) {
    return (
      <EmptyState
        title="لا كلمات كافية بعد"
        body="نصنع الورقة من كلماتك المحفوظة. احفظ أربع كلمات أو أكثر ثم ارجع إلى هنا."
        action={<Button onClick={() => navigate("/discover")}>شاهد المقاطع</Button>}
      />
    );
  }

  return (
    <>
      <div className="ws-screen mx-auto mb-5 flex max-w-[210mm] flex-wrap items-center gap-3">
        <div role="group" aria-label="أي كلمات؟" className="flex gap-2">
          {PICKS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={pick === id}
              onClick={() => {
                setPick(id);
                setTurn(0);
              }}
              className={cn(
                "min-h-11 rounded-full px-4 text-sm font-semibold transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                pick === id ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-foreground/10",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={() => setTurn(turn + 1)} className="ms-auto">
          <RefreshCw aria-hidden />
          <span>ورقة أخرى</span>
        </Button>
        <Button onClick={() => window.print()} className="flex-1 sm:flex-none">
          <Printer aria-hidden />
          <span>اطبعها أو احفظها ملفاً</span>
        </Button>
      </div>
      <div className="mx-auto max-w-[210mm] overflow-hidden rounded-2xl border border-border print:max-w-none print:overflow-visible print:rounded-none print:border-0">
        <WorksheetSheet sheet={sheet} />
      </div>
    </>
  );
}

export default PrintWorksheet;
