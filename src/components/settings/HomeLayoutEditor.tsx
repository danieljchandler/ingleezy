import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { ChevronUp, ChevronDown, RotateCcw, LayoutDashboard } from "lucide-react";
import { useHomeLayout } from "@/hooks/useHomeLayout";
import { HOME_SECTIONS } from "@/lib/homeLayout";
import { cn } from "@/lib/utils";

export const HomeLayoutEditor = () => {
  const { state, toggleSection, moveSection, reset } = useHomeLayout();

  const orderedSections = state.order
    .map((id) => HOME_SECTIONS.find((s) => s.id === id))
    .filter((s): s is (typeof HOME_SECTIONS)[number] => Boolean(s));

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <LayoutDashboard className="h-4 w-4" />
          تخطيط الرئيسية
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={reset}
          className="text-xs text-muted-foreground"
        >
          <RotateCcw className="h-3 w-3 me-1" />
          إعادة الضبط
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        شغّل الأقسام أو أطفئها، وأعد ترتيبها في صفحتك الرئيسية.
      </p>

      <div className="space-y-2">
        {orderedSections.map((section, index) => {
          const visible = !state.hidden.includes(section.id);
          const isFirst = index === 0;
          const isLast = index === orderedSections.length - 1;

          return (
            <div
              key={section.id}
              className={cn(
                "flex items-center gap-2 p-3 rounded-xl border bg-card transition-colors",
                visible ? "border-border" : "border-border/40 opacity-60",
              )}
            >
              {/* Stacked 20px arrows for a mouse. On touch they sit side by side at
                  44px (Apple's minimum): stacked, every row would be 88px tall, and
                  the text can spare the width. */}
              <div className="flex shrink-0 flex-col coarse:flex-row">
                <button
                  onClick={() => moveSection(section.id, -1)}
                  disabled={isFirst}
                  className={cn(
                    "h-5 w-5 coarse:h-11 coarse:w-11 flex items-center justify-center rounded coarse:rounded-lg text-muted-foreground",
                    "hover:bg-muted hover:text-foreground transition-colors",
                    "disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted-foreground",
                  )}
                  aria-label={`حرّك ${section.label} للأعلى`}
                >
                  <ChevronUp className="h-3.5 w-3.5 coarse:h-4 coarse:w-4" />
                </button>
                <button
                  onClick={() => moveSection(section.id, 1)}
                  disabled={isLast}
                  className={cn(
                    "h-5 w-5 coarse:h-11 coarse:w-11 flex items-center justify-center rounded coarse:rounded-lg text-muted-foreground",
                    "hover:bg-muted hover:text-foreground transition-colors",
                    "disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted-foreground",
                  )}
                  aria-label={`حرّك ${section.label} للأسفل`}
                >
                  <ChevronDown className="h-3.5 w-3.5 coarse:h-4 coarse:w-4" />
                </button>
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-medium text-foreground text-sm truncate">
                  {section.label}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {section.description}
                  {section.alwaysOn && " · يظهر دائماً"}
                </p>
              </div>

              <Switch
                checked={visible}
                disabled={section.alwaysOn}
                onCheckedChange={() => toggleSection(section.id)}
                aria-label={`أظهر أو أخفِ ${section.label}`}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
};
