import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { describeQueryError } from "@/lib/queryErrors";
import { cn } from "@/lib/utils";

/**
 * What a screen says when its data did not arrive.
 *
 * The counterpart of EmptyState: that one is "there is nothing here yet", this
 * one is "we could not find out". Showing the first for both made an outage
 * read as an empty account.
 */
export interface QueryErrorStateProps {
  error: unknown;
  /** Usually the query's `refetch`. Omitted, the button reloads the page. */
  onRetry?: () => void;
  /** Overrides the classified title, e.g. "تعذّر تحميل أصدقائك". */
  title?: string;
  /** `inline` is the compact form for a section inside an otherwise fine page. */
  size?: "page" | "inline";
  className?: string;
}

export function QueryErrorState({ error, onRetry, title, size = "page", className }: QueryErrorStateProps) {
  const navigate = useNavigate();
  const copy = describeQueryError(error);
  const Icon = copy.kind === "network" ? WifiOff : AlertTriangle;
  const retry = () => {
    if (copy.kind === "auth") navigate("/auth");
    else if (onRetry) onRetry();
    else window.location.reload();
  };

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        size === "page" ? "px-6 py-16" : "rounded-3xl bg-card px-4 py-6",
        className,
      )}
    >
      <Icon className={cn("mb-3 text-muted-foreground", size === "page" ? "h-10 w-10" : "h-6 w-6")} aria-hidden />
      <h2 className={cn("font-sans font-semibold text-foreground", size === "page" ? "text-xl leading-8" : "text-base leading-7")}>
        {title ?? copy.title}
      </h2>
      <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">{copy.description}</p>
      <Button variant={copy.kind === "auth" ? "default" : "outline"} className="mt-4 min-h-11 gap-2" onClick={retry}>
        {copy.kind !== "auth" && <RefreshCw className="h-4 w-4" aria-hidden />}
        {copy.action}
      </Button>
    </div>
  );
}
