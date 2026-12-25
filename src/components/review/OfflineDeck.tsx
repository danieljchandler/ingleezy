import { DeckNotice } from "@/components/review/DeckNotice";
import { Button } from "@/components/ui/button";

interface OfflineDeckProps {
  onHome: () => void;
}

/**
 * Shown when a deck's initial fetch is paused offline before any cards arrive.
 */
export const OfflineDeck = ({ onHome }: OfflineDeckProps) => (
  <DeckNotice
    role="status"
    word="Offline"
    title="أنت غير متصل بالإنترنت"
    body="ستتحمّل مراجعاتك فور عودة الاتصال."
  >
    <Button variant="outline" onClick={onHome} className="h-12 px-6">
      العودة إلى الرئيسية
    </Button>
  </DeckNotice>
);
