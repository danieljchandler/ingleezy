import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/EmptyState";

/** A load that failed: says so and offers the retry, so it never reads as "nothing here". */
export function LoadFailed({
  title,
  body = "تحقّق من الاتصال وحاول مرة أخرى.",
  onRetry,
  variant = "page",
}: {
  title: string;
  body?: string;
  onRetry: () => void;
  variant?: "page" | "inline";
}) {
  return (
    <div role="alert">
      <EmptyState title={title} body={body} variant={variant} action={<Button onClick={onRetry}>حاول مرة أخرى</Button>} />
    </div>
  );
}
