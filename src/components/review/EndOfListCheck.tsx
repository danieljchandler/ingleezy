import { AppShell } from "@/components/layout/AppShell";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { DeckNotice } from "@/components/review/DeckNotice";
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
}: EndOfListCheckProps) =>
  failed ? (
    <DeckNotice
      role="alert"
      word="Again"
      title="تعذّر التحقق من وجود بطاقات أخرى"
      body={<>{kept} حاول مرة أخرى بعد قليل.</>}
    >
      {onRetry && (
        <Button onClick={onRetry} className="h-12 px-6">
          أعد المحاولة
        </Button>
      )}
      <Button variant="outline" onClick={onHome} className="h-12 px-6">
        العودة إلى الرئيسية
      </Button>
    </DeckNotice>
  ) : stillChecking ? (
    <DeckNotice
      role="status"
      word="Checking"
      title="ما زلنا نتحقق من وجود بطاقات أخرى"
      body={
        <>
          {online ? "الاتصال بطيء." : "أنت غير متصل بالإنترنت."} {kept}
        </>
      }
    >
      <Button variant="outline" onClick={onHome} className="h-12 px-6">
        العودة إلى الرئيسية
      </Button>
    </DeckNotice>
  ) : (
    <AppShell compact>
      <LoadingPanel variant="page" statusOverride="جارٍ التحقق من البطاقات..." />
    </AppShell>
  );
