import { useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { ExerciseSummary } from "@/components/practice/ExerciseSummary";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { useTutorUpload } from "@/hooks/useTutorUpload";
import { CandidateList } from "@/components/tutor/CandidateList";
import { useAuth } from "@/hooks/useAuth";
import { PAGE_HINTS } from "@/lib/pageHints";

const TutorUpload = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    step,
    file,
    audioUrl,
    candidates,
    progress,
    progressLabel,
    processFile,
    updateCandidate,
    approveCandidate,
    rejectCandidate,
    createFlashcards,
    setStep,
  } = useTutorUpload();

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const validTypes = [
      "audio/mpeg", "audio/mp3", "audio/wav", "audio/m4a", "audio/ogg",
      "video/mp4", "video/webm", "video/quicktime", "audio/mp4",
    ];

    if (
      !validTypes.includes(selectedFile.type) &&
      !selectedFile.name.match(/\.(mp3|wav|m4a|ogg|mp4|webm|mov)$/i)
    ) {
      toast.error("نوع ملف غير مدعوم", { description: "ارفع ملف صوت أو فيديو" });
      return;
    }

    processFile(selectedFile);
  }, [processFile]);

  const handleDrop = useCallback((e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) processFile(droppedFile);
  }, [processFile]);

  const approvedCount = candidates.filter(c => c.status === "approved").length;

  const header = (
    <PageHeader
      title="رفع درس خصوصي"
      word="Lesson"
      wordArabic="درس"
      section="كلمات"
      hint={PAGE_HINTS["tutor-upload"]}
      subtitle={step === "upload" ? "ارفع تسجيل درسك مع معلّمك، ونستخرج منه كلمات تراجعها." : undefined}
    />
  );

  if (!isAuthenticated) {
    return (
      <AppShell>
        <div className="mb-3 empty:hidden"><PageCorner /></div>
        {header}
        <EmptyState
          title="سجّل الدخول لاستخدام رفع الدرس"
          action={<Button onClick={() => navigate("/auth")}>تسجيل الدخول</Button>}
        />
      </AppShell>
    );
  }

  return (
    <AppShell>
      {header}

      {step === "upload" && (
        <>
          <button
            type="button"
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full flex-col items-center rounded-3xl border border-dashed border-foreground/40 px-6 py-14 text-center transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Upload className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden />
            <span className="text-lg font-semibold leading-8">اختر ملف صوت أو فيديو</span>
            <span className="mt-1 text-[13px] leading-6 text-muted-foreground">أو أفلته هنا</span>
            <span dir="ltr" className="text-[13px] leading-6 text-muted-foreground">MP3, WAV, M4A, MP4, WebM</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*"
            onChange={handleFileSelect}
            className="hidden"
            aria-label="ملف الدرس"
          />
        </>
      )}

      {(step === "processing" || step === "creating") && (
        <div className="space-y-3 rounded-3xl bg-card p-5" role="status">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-lg font-semibold leading-8">{progressLabel}</p>
            <span className="font-display text-2xl font-bold tabular-nums">{Math.round(progress)}%</span>
          </div>
          <Progress value={progress} aria-label="تقدّم المعالجة" />
          {file && (
            <p data-no-translate dir="auto" className="truncate text-[13px] leading-6 text-muted-foreground">{file.name}</p>
          )}
        </div>
      )}

      {step === "review" &&
        (candidates.length === 0 ? (
          <EmptyState
            title="لم نجد كلمات نقترحها"
            body="جرّب تسجيلاً أوضح أو أطول."
            action={<Button onClick={() => setStep("upload")}>ارفع مقطعاً آخر</Button>}
          />
        ) : (
          <div>
            <p className="mb-4 text-[15px] leading-7 text-muted-foreground">
              صحّح ما يحتاج إلى تصحيح، ثم اقبل الكلمات التي تريدها بطاقات.
            </p>
            <CandidateList
              candidates={candidates}
              audioUrl={audioUrl}
              onUpdate={updateCandidate}
              onApprove={approveCandidate}
              onReject={rejectCandidate}
            />
            {approvedCount > 0 && (
              <div className="sticky bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-10 mt-6 md:bottom-4">
                <Button size="lg" onClick={createFlashcards} className="w-full shadow-lg">
                  {`أنشئ البطاقات (${approvedCount})`}
                </Button>
              </div>
            )}
          </div>
        ))}

      {step === "confirm" && (
        <ExerciseSummary
          title="البطاقات جاهزة!"
          figure={approvedCount}
          titleAs="h2"
          caption="أُضيفت إلى كلماتك"
          actions={
            <>
              <Button variant="outline" onClick={() => setStep("upload")}>ارفع مقطعاً آخر</Button>
              <Button onClick={() => navigate("/my-words")}>افتح كلماتي</Button>
            </>
          }
        />
      )}
    </AppShell>
  );
};

export default TutorUpload;
