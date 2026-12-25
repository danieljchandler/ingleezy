import { SearchX } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/button";

/**
 * What a page that opens one record says when the id names nothing.
 *
 * The third of the "no data" states, beside EmptyState ("nothing here yet")
 * and QueryErrorState ("we could not find out"): the lookup worked and the row
 * is not there. Without it an id route renders its page around nothing, such as
 * an edit form that saves into a row that does not exist.
 */
export interface RecordNotFoundProps {
  title: string;
  /** One line on why, e.g. "ربما حُذف". */
  body?: string;
  /** The list this record would have been opened from. */
  backTo: string;
  backLabel: string;
  /** `screen` fills a bare page, for admin forms outside the app shell. */
  layout?: "page" | "screen";
}

export function RecordNotFound({ title, body, backTo, backLabel, layout = "page" }: RecordNotFoundProps) {
  const state = (
    <EmptyState
      icon={SearchX}
      title={title}
      body={body}
      action={
        <Button asChild variant="outline" className="min-h-11">
          <Link to={backTo}>{backLabel}</Link>
        </Button>
      }
    />
  );
  if (layout === "page") return state;
  return <div className="flex min-h-screen items-center justify-center bg-background">{state}</div>;
}
