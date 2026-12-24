import { Link } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FailureCardProps {
  failure: { kind: "cap"; signIn?: boolean } | { kind: string; text: string };
  onRetry: () => void;
  className?: string;
}

/** An AI call that did not answer, where the answer would have been, with the way on. */
export function FailureCard({ failure, onRetry, className }: FailureCardProps) {
  const visitor = "signIn" in failure && failure.signIn;
  return (
    <div role="status" className={cn("rounded-2xl border border-border px-4 py-3 text-sm leading-6", className)}>
      {"text" in failure ? (
        <>
          <p>{failure.text}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2 coarse:min-h-11" onClick={onRetry}>
            <RotateCcw />
            أعد المحاولة
          </Button>
        </>
      ) : (
        <>
          <p className="font-semibold">بلغت حدّك المجاني اليوم</p>
          <p className="text-[13px] text-muted-foreground">
            {visitor ? "أنشئ حساباً مجانياً لتكمل الآن." : "يعود المعلّم غداً، أو رقِّ اشتراكك لتكمل الآن."}
          </p>
          <Button asChild size="sm" className="mt-2 coarse:min-h-11">
            <Link to={visitor ? "/auth" : "/pricing"}>{visitor ? "أنشئ حساباً" : "رقِّ اشتراكك"}</Link>
          </Button>
        </>
      )}
    </div>
  );
}
