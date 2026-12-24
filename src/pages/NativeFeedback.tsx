import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { fullDayText } from "@/lib/dayText";
import { Loader2, PenLine } from "lucide-react";
import { toast } from "sonner";

interface FeedbackRequest {
  id: string;
  dialect: string;
  text: string;
  status: "pending" | "answered" | "declined";
  response_text: string | null;
  reviewer_notes: string | null;
  created_at: string;
  answered_at: string | null;
}

interface FeedbackStatus {
  balance: number;
  requests: FeedbackRequest[];
  credits_per_pack: number;
  purchase_enabled: boolean;
}

const STATUS_TEXT: Record<FeedbackRequest["status"], string> = {
  pending: "بانتظار الرد",
  answered: "وصل الرد",
  declined: "أُعيد الرصيد",
};

/**
 * Paid native feedback: write something in English, a real native speaker
 * corrects it within the reviewers' normal queue, the answer lands here.
 * A dismissed request refunds its credit automatically (the settle trigger).
 */
const NativeFeedback = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { activeDialect } = useDialect();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<FeedbackStatus | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke("native-feedback", {
      body: { action: "status" },
    });
    if (!error && data && typeof data.balance === "number") {
      setStatus(data as FeedbackStatus);
      setLoadError(null);
    } else {
      setLoadError(error ?? new Error("native-feedback returned no balance"));
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth");
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  // Returning from Stripe: confirm the session (exactly-once server-side),
  // then drop the param so a bookmark doesn't re-confirm forever.
  useEffect(() => {
    const sessionId = searchParams.get("purchase");
    if (!sessionId || !user) return;
    void (async () => {
      const { data } = await supabase.functions.invoke("native-feedback", {
        body: { action: "confirm", sessionId },
      });
      if (data?.ok) toast.success("أُضيفت الأرصدة!");
      else toast.error("لم نتأكد من عملية الشراء بعد. حدّث الصفحة بعد قليل.");
      setSearchParams({}, { replace: true });
      void load();
    })();
  }, [searchParams, setSearchParams, user, load]);

  const submit = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("native-feedback", {
        body: { action: "submit", dialect: activeDialect, text },
      });
      if (error || data?.error) {
        toast.error((data as { message?: string } | null)?.message ?? "لم يصل الطلب، حاول مرة أخرى.");
        return;
      }
      toast.success("أُرسل! سيرد عليك متحدث أصلي خلال 48 ساعة تقريباً.");
      setText("");
      void load();
    } finally {
      setBusy(false);
    }
  };

  const buy = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("native-feedback", {
        body: { action: "purchase" },
      });
      if (error || !data?.url) {
        toast.error("لم تبدأ عملية الشراء، حاول مرة أخرى.");
        return;
      }
      window.open(data.url as string, "_blank");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="ملاحظات متحدث أصلي"
        word="Feedback"
        wordArabic="ملاحظات"
        subtitle="اكتب شيئاً بالإنجليزية ويصحّحه لك متحدث أصلي، غالباً خلال 48 ساعة. كل طلب برصيد واحد، ونعيد الرصيد إن لم نستطع الرد."
      />

      {status === null ? (
        loadError ? <QueryErrorState error={loadError} onRetry={() => void load()} /> : <LoadingPanel variant="page" />
      ) : (
        <>
          <div className="mb-6 flex items-center justify-between gap-3 border-y border-border py-3">
            <div className="flex items-baseline gap-2.5">
              <span className="font-display text-3xl font-bold leading-10">{status.balance}</span>
              <span className="text-sm text-muted-foreground">الأرصدة</span>
            </div>
            {status.purchase_enabled && (
              <Button onClick={buy} disabled={busy} variant="outline" className="min-h-11">
                {`اشترِ ${status.credits_per_pack} رصيد`}
              </Button>
            )}
          </div>

          <div className="mb-10 space-y-2.5">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="اكتب بضع جمل بالإنجليزية…"
              dir="auto"
              rows={5}
              className="text-base leading-7"
              aria-label="نصّك"
            />
            <div className="flex items-center justify-between gap-3">
              <span dir="ltr" className="text-xs text-muted-foreground">{text.trim().length}/2000</span>
              <Button
                onClick={submit}
                disabled={busy || text.trim().length < 20 || status.balance < 1}
                className="min-h-11 gap-1.5"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PenLine className="h-4 w-4" aria-hidden />}
                أرسل إلى متحدث أصلي
              </Button>
            </div>
            {status.balance < 1 && (
              <p className="text-sm leading-6 text-muted-foreground">
                {status.purchase_enabled
                  ? "نفد رصيدك، اشترِ باقة من الأعلى لتتابع."
                  : "أرصدة الملاحظات غير متاحة للبيع بعد، عد قريباً."}
              </p>
            )}
          </div>

          <h2 className="mb-1 font-sans text-base font-semibold leading-7">طلباتك</h2>
          {status.requests.length === 0 ? (
            <EmptyState icon={PenLine} title="لا طلبات بعد" body="اكتب فقرة قصيرة وأرسلها لترى أول تصحيح هنا." />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {status.requests.map((request) => (
                <li key={request.id} className="py-4">
                  <p className="flex justify-between gap-3 text-[13px] leading-5 text-muted-foreground">
                    <span className="font-semibold text-foreground">{STATUS_TEXT[request.status]}</span>
                    <span>{fullDayText(request.created_at)}</span>
                  </p>
                  <p dir="auto" className="mt-1.5 text-base leading-7" data-no-translate>{request.text}</p>
                  {request.response_text && (
                    <>
                      <p className="mt-3 text-[13px] leading-5 text-muted-foreground">صيغة المتحدث الأصلي</p>
                      <p dir="auto" className="text-base font-semibold leading-7" data-no-translate>{request.response_text}</p>
                    </>
                  )}
                  {request.reviewer_notes && (
                    <p dir="auto" className="mt-1.5 text-sm leading-6 text-muted-foreground" data-no-translate>{request.reviewer_notes}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AppShell>
  );
};

export default NativeFeedback;
