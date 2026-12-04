import { AppShell } from "@/components/layout/AppShell";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { Button } from "@/components/ui/button";

interface EndOfListCheckProps {
  stillChecking: boolean;
  failed?: boolean;
  online: boolean;
  kept: string;
  onRetry?: () => void;
  onHome: () => void;
}

/**
 * Shown at the end of a saved deck list while checking for newly due cards.
 */
export const EndOfListCheck = ({
  stillChecking,
  failed = false,
  online,
  kept,
  onRetry,
  onHome,
}: EndOfListCheckProps) => (
  <AppShell compact>
    {failed ? (
      <div className="max-w-md mx-auto text-center pt-24" role="alert">
        <h1 className="text-xl font-bold text-foreground mb-3">تعذّر التحقق من وجود بطاقات أخرى</h1>
        <p className="text-muted-foreground mb-8">{kept} حاول مرة أخرى بعد قليل.</p>
        <div className="flex items-center justify-center gap-3">
          {onRetry && <Button onClick={onRetry}>أعد المحاولة</Button>}
          <Button variant="outline" onClick={onHome}>
            الرئيسية
          </Button>
        </div>
      </div>
    ) : stillChecking ? (
      <div className="max-w-md mx-auto text-center pt-24" role="status">
        <h1 className="text-xl font-bold text-foreground mb-3">ما زلنا نتحقق من وجود بطاقات أخرى</h1>
        <p className="text-muted-foreground mb-8">
          {online ? "الاتصال بطيء." : "أنت غير متصل بالإنترنت."} {kept}
        </p>
        <Button variant="outline" onClick={onHome}>
          الرئيسية
        </Button>
      </div>
    ) : (
      <LoadingPanel variant="page" statusOverride="جارٍ التحقق من البطاقات..." />
    )}
  </AppShell>
);
