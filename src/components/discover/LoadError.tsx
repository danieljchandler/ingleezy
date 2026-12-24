import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/EmptyState";

/** The read failed, which is not the same as there being nothing: say so and offer another try. */
export function LoadError({ title, onRetry, retrying = false }: { title: string; onRetry: () => void; retrying?: boolean }) {
  return (
    <div role="alert">
      <EmptyState
        title={title}
        body="تحقّق من اتصالك ثم حاول مرة أخرى."
        action={
          <Button onClick={onRetry} disabled={retrying}>
            حاول مرة أخرى
          </Button>
        }
      />
    </div>
  );
}
