import { Button } from "@/components/ui/button";

/** A read that failed: says so, why, and offers the retry, so it never reads as an empty list. */
export function AdminLoadFailed({ what, error, onRetry }: { what: string; error?: unknown; onRetry: () => void }) {
  const reason = (error as { message?: string } | null)?.message;
  return (
    <div role="alert" className="border-y border-border py-12 text-center">
      <p className="font-medium">Failed to load {what}</p>
      {reason && <p className="mx-auto mt-1 max-w-prose break-words text-sm text-muted-foreground">{reason}</p>}
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
