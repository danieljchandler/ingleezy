import { cn } from "@/lib/utils";

export type PracticeLevel = "beginner" | "intermediate" | "advanced";

const LEVELS: readonly { id: PracticeLevel; label: string }[] = [
  { id: "beginner", label: "مبتدئ" },
  { id: "intermediate", label: "متوسط" },
  { id: "advanced", label: "متقدّم" },
];

/** Beginner, intermediate or advanced: one row, one of them on. */
export function LevelPicker({
  value,
  onChange,
  label = "المستوى",
  className,
}: {
  value: string;
  onChange: (level: PracticeLevel) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex gap-1 rounded-2xl bg-muted p-1", className)}>
      {LEVELS.map((level) => (
        <button
          key={level.id}
          type="button"
          aria-pressed={value === level.id}
          onClick={() => onChange(level.id)}
          className={cn(
            "min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === level.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {level.label}
        </button>
      ))}
    </div>
  );
}
