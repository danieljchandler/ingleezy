import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";

interface DeckLoadFailedProps {
  onRetry: () => void;
  onHome?: () => void;
}

/**
 * Shown when the initial due list fetch failed and no cached cards exist.
 */
export const DeckLoadFailed = ({ onRetry, onHome }: DeckLoadFailedProps) => (
  <AppShell compact>
    <div className="max-w-md mx-auto text-center pt-24" role="alert">
      <h1 className="text-xl font-bold text-foreground mb-3">لم تتحمّل مراجعاتك</h1>
      <p className="text-muted-foreground mb-8">
        تحقّق من اتصالك وأعد المحاولة — بطاقاتك وتقدّمك محفوظان.
      </p>
      <div className="flex items-center justify-center gap-3">
        <Button onClick={onRetry}>أعد المحاولة</Button>
        {onHome && (
          <Button variant="outline" onClick={onHome}>
            الرئيسية
          </Button>
        )}
      </div>
    </div>
  </AppShell>
);
