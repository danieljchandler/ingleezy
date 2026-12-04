import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";

interface OfflineDeckProps {
  onHome: () => void;
}

/**
 * Shown when a deck's initial fetch is paused offline before any cards arrive.
 */
export const OfflineDeck = ({ onHome }: OfflineDeckProps) => (
  <AppShell compact>
    <div className="max-w-md mx-auto text-center pt-24" role="status">
      <h1 className="text-xl font-bold text-foreground mb-3">أنت غير متصل بالإنترنت</h1>
      <p className="text-muted-foreground mb-8">ستتحمّل مراجعاتك فور عودة الاتصال.</p>
      <Button variant="outline" onClick={onHome}>
        الرئيسية
      </Button>
    </div>
  </AppShell>
);
