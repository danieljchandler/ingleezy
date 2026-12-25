import type { ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** One group of settings, and the entry the side list makes for it. */
export interface SettingsGroupMeta {
  /** Also the anchor the side list links to, so it lands in the address. */
  id: string;
  label: string;
}

/**
 * A labelled region of settings.
 *
 * A `<section>` on this page means one setting, so a group is a region instead:
 * the same landmark to a screen reader, without making `section` ambiguous.
 */
export function SettingsGroup({ group, children }: { group: SettingsGroupMeta; children: ReactNode }) {
  return (
    <div id={group.id} role="region" aria-labelledby={`${group.id}-heading`} className="scroll-mt-20 lg:scroll-mt-6">
      <h2
        id={`${group.id}-heading`}
        className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7"
      >
        {group.label}
      </h2>
      {children}
    </div>
  );
}

const ROW = "border-b border-border";
const TITLE = "font-sans text-[15px] font-semibold leading-6 text-foreground";
const HELP = "text-[13px] leading-5 text-muted-foreground";

/**
 * A setting with several choices: its name and its current value on one line,
 * the choices underneath once it is opened.
 */
export function SettingDisclosure({
  title,
  value,
  help,
  children,
}: {
  title: string;
  /** What it is set to now. */
  value: ReactNode;
  help?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={ROW}>
      <details className="group">
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <h3 className={cn(TITLE, "shrink-0")}>{title}</h3>
          <span className="min-w-0 flex-1 truncate text-end text-sm leading-6 text-muted-foreground">{value}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-3 pb-5">
          {help && <p className={HELP}>{help}</p>}
          {children}
        </div>
      </details>
    </section>
  );
}

/** A setting whose control is short enough to stay in view, and so says its own value. */
export function SettingRow({ title, help, children }: { title: string; help?: ReactNode; children?: ReactNode }) {
  return (
    <section className={cn(ROW, "space-y-2.5 py-4")}>
      <div>
        <h3 className={TITLE}>{title}</h3>
        {help && <p className={cn("mt-0.5", HELP)}>{help}</p>}
      </div>
      {children}
    </section>
  );
}

/** One on/off setting. */
export function SettingSwitch({
  title,
  help,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  help?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <section className={cn(ROW, "flex items-center justify-between gap-4 py-3.5")}>
      <div className="min-w-0">
        <h3 className={TITLE}>{title}</h3>
        {help && <p className={cn("mt-0.5", HELP)}>{help}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={title} />
    </section>
  );
}

const CHOICE =
  "min-h-11 rounded-2xl border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHOSEN = "border-primary bg-primary font-semibold text-primary-foreground";
const UNCHOSEN = "border-border bg-card text-foreground hover:border-foreground/40";

/** Two to four short answers side by side, exactly one of them on. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(CHOICE, "flex-1 px-3 py-2", option.value === value ? CHOSEN : UNCHOSEN)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One answer of a longer list. `aria-pressed` carries the state, the tick shows it. */
export function Choice({
  selected,
  onClick,
  label,
  mark,
  detail,
  pill = false,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  /** Drawn before the label, e.g. the dialect's flag. */
  mark?: string;
  detail?: string;
  /** Sized to its words, for a set that wraps. */
  pill?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        CHOICE,
        "flex items-center gap-2 text-start",
        pill ? "px-4 py-2" : "w-full px-4 py-2.5",
        selected ? CHOSEN : UNCHOSEN,
      )}
    >
      {mark && <span aria-hidden>{mark}</span>}
      <span className="min-w-0">{label}</span>
      {detail && (
        <span className={cn("ms-auto text-[13px] font-normal", selected ? "text-primary-foreground" : "text-muted-foreground")}>
          {detail}
        </span>
      )}
      {selected && <Check className={cn("h-4 w-4 shrink-0", !detail && !pill && "ms-auto")} aria-hidden />}
    </button>
  );
}
