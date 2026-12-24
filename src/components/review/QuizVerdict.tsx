import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Right or not, and what the answer was. Read out politely: the learner has just tapped. */
export const QuizVerdict = ({ correct, children }: { correct: boolean; children: ReactNode }) => {
  const Icon = correct ? Check : X;
  return (
    <p
      role="status"
      className={cn(
        "flex items-center justify-center gap-2 text-center text-[15px] font-semibold leading-6 animate-in fade-in duration-200",
        correct ? "text-success" : "text-destructive",
      )}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
};
