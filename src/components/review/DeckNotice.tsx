import type { ReactNode } from "react";
import { Loader2, LogIn } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";

/** A review page with no card on it: what happened, and what to do about it. */
export const DeckNotice = ({
  word,
  title,
  body,
  role,
  children,
}: {
  /** The English word drawn over the title. */
  word: string;
  title: string;
  body: ReactNode;
  role?: "alert" | "status";
  /** The way on: one or two buttons. */
  children?: ReactNode;
}) => (
  <AppShell compact>
    <div className="mb-4">
      <PageCorner />
    </div>
    <div role={role}>
      <PageHeader section="مراجعة" word={word} title={title} subtitle={body} />
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  </AppShell>
);

/** The deck is on its way: a card-shaped space, so the page does not jump when it lands. */
export const DeckLoading = ({ label = "جارٍ تحميل مراجعاتك..." }: { label?: string }) => (
  <AppShell compact wide>
    <div
      role="status"
      className="flex min-h-[calc(100dvh-12rem)] flex-col items-center justify-center gap-4 rounded-[28px] bg-card text-muted-foreground"
    >
      <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
      <p>{label}</p>
    </div>
  </AppShell>
);

export const DeckSignedOut = ({ body }: { body: string }) => {
  const navigate = useNavigate();
  return (
    <DeckNotice word="Sign in" title="تسجيل الدخول مطلوب" body={body}>
      <Button onClick={() => navigate("/auth")} className="h-12 gap-2 px-6">
        <LogIn className="h-4 w-4" aria-hidden />
        تسجيل الدخول
      </Button>
    </DeckNotice>
  );
};
