import { DeckNotice } from "@/components/review/DeckNotice";
import { Button } from "@/components/ui/button";

interface DeckLoadFailedProps {
  onRetry: () => void;
  onHome?: () => void;
}

/**
 * Shown when the initial due list fetch failed and no cached cards exist.
 * It must never look like a finished deck.
 */
export const DeckLoadFailed = ({ onRetry, onHome }: DeckLoadFailedProps) => (
  <DeckNotice
    role="alert"
    word="Again"
    title="لم تتحمّل مراجعاتك"
    body="تحقّق من اتصالك وأعد المحاولة — بطاقاتك وتقدّمك محفوظان."
  >
    <Button onClick={onRetry} className="h-12 px-6">
      أعد المحاولة
    </Button>
    {onHome && (
      <Button variant="outline" onClick={onHome} className="h-12 px-6">
        العودة إلى الرئيسية
      </Button>
    )}
  </DeckNotice>
);
