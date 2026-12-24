import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import type { ReviewDeckId, ReviewSession } from "@/hooks/useReviewSession";
import { arCount } from "@/lib/strings";

interface SessionHandoffProps {
  /** The deck the learner just finished. */
  deckId: ReviewDeckId;
  session: ReviewSession;
  /** Shown when this deck has nothing due. */
  message: string;
  /** Where "done" goes once every deck is clear. */
  fallbackLabel: string;
  fallbackRoute: string;
  /** Optional extra content (e.g. per-deck stats) above the action button. */
  children?: React.ReactNode;
}

const countCards = (n: number) =>
  arCount(n, { one: "بطاقة واحدة", two: "بطاقتان", few: "بطاقات", many: "بطاقة" });

/**
 * End-of-deck state for a review session. When another deck still has cards
 * due, this offers to continue into it so the learner clears everything due in
 * one sitting instead of dead-ending on "أنجزت كل المراجعات" while cards wait in a
 * deck they'd have to remember to visit.
 */
export const SessionHandoff = ({
  deckId,
  session,
  message,
  fallbackLabel,
  fallbackRoute,
  children,
}: SessionHandoffProps) => {
  const navigate = useNavigate();
  const next = session.nextDeck(deckId);
  // The other decks read as empty until their counts arrive, and for good if
  // they never do. Neither is "all done".
  const unsure = !next && (session.isLoading || !!session.isError);

  return (
    <div>
      <PageHeader
        section="مراجعة"
        word={next ? "Next" : "Done"}
        title={next || unsure ? "أنهيت هذه المجموعة" : "أنجزت كل المراجعات!"}
        subtitle={
          next
            ? `${message} ${countCards(next.due)} ما زالت مستحقة في ${next.label}.`
            : message
        }
      />

      <div className="space-y-6">
        {children}

        {unsure && !session.isLoading && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-4">
            <p className="text-sm text-foreground">تعذّر التحقق من المجموعات الأخرى، وقد تكون فيها بطاقات مستحقة.</p>
            {session.retry && (
              <Button variant="outline" onClick={session.retry} className="h-11">
                تحقّق من جديد
              </Button>
            )}
          </div>
        )}
        {unsure && session.isLoading && (
          <p role="status" className="text-sm text-muted-foreground">
            نتحقق من المجموعات الأخرى...
          </p>
        )}

        {next ? (
          <Button onClick={() => navigate(next.route)} className="h-14 w-full text-base">
            تابع مع {countCards(next.due)} في {next.label}
          </Button>
        ) : (
          <Button
            variant={unsure ? "outline" : "default"}
            onClick={() => navigate(fallbackRoute)}
            className="h-14 w-full text-base"
          >
            {fallbackLabel}
          </Button>
        )}
      </div>
    </div>
  );
};
