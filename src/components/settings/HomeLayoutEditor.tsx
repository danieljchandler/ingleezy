import { ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useHomeLayout } from "@/hooks/useHomeLayout";
import { HOME_SECTIONS } from "@/lib/homeLayout";
import { SettingDisclosure } from "./SettingsGroup";

const ARROW =
  "grid h-11 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30";

/** Which sections the Today page shows, and in what order. */
export const HomeLayoutEditor = () => {
  const { state, toggleSection, moveSection, reset } = useHomeLayout();
  const sections = state.order
    .map((id) => HOME_SECTIONS.find((s) => s.id === id))
    .filter((s): s is (typeof HOME_SECTIONS)[number] => Boolean(s));
  const shown = sections.filter((s) => !state.hidden.includes(s.id)).length;

  return (
    <SettingDisclosure
      title="صفحة اليوم"
      value={shown === sections.length ? "كل الأقسام ظاهرة" : `${shown} من ${sections.length} أقسام`}
      help="أظهر الأقسام أو أخفها، ورتّبها كما تحب."
    >
      <ul>
        {sections.map((section, index) => (
          <li key={section.id} className="flex items-center gap-2 border-t border-border py-1.5">
            <span className="flex shrink-0">
              <button
                type="button"
                onClick={() => moveSection(section.id, -1)}
                disabled={index === 0}
                className={ARROW}
                aria-label={`حرّك ${section.label} للأعلى`}
              >
                <ChevronUp className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => moveSection(section.id, 1)}
                disabled={index === sections.length - 1}
                className={ARROW}
                aria-label={`حرّك ${section.label} للأسفل`}
              >
                <ChevronDown className="h-4 w-4" aria-hidden />
              </button>
            </span>
            <div className="min-w-0 flex-1 py-1.5">
              <p className="text-sm font-medium leading-6">{section.label}</p>
              <p className="text-[13px] leading-5 text-muted-foreground">
                {section.alwaysOn ? "يظهر دائماً" : section.description}
              </p>
            </div>
            <Switch
              checked={!state.hidden.includes(section.id)}
              disabled={section.alwaysOn}
              onCheckedChange={() => toggleSection(section.id)}
              aria-label={`أظهر أو أخفِ ${section.label}`}
            />
          </li>
        ))}
      </ul>
      <Button variant="outline" className="min-h-11 gap-2" onClick={reset}>
        <RotateCcw className="h-4 w-4" aria-hidden />
        الترتيب الأصلي
      </Button>
    </SettingDisclosure>
  );
};
