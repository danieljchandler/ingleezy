import { useDisplayPrefs } from "@/hooks/useDisplayPrefs";
import { Switch } from "@/components/ui/switch";
import { SettingDisclosure } from "./SettingsGroup";

const ROWS: Array<{
  key: "showArabic" | "showTashkil" | "showFormal" | "showEnglish";
  label: string;
  desc: string;
}> = [
  { key: "showArabic", label: "شرح بلهجتك", desc: "المعنى بلهجتك التي اخترتها" },
  { key: "showTashkil", label: "التشكيل", desc: "إظهار الحركات على الحروف العربية" },
  { key: "showFormal", label: "الفصحى", desc: "نسخة بالعربية الفصحى، عند توفرها" },
  { key: "showEnglish", label: "النص الإنجليزي", desc: "النص بالإنجليزية، عند توفره" },
];

/** What shows by default wherever a renderer reads `useDisplayPrefs`: lessons, transcripts, stories, reading. */
export function DisplayPrefsEditor() {
  const { prefs, update } = useDisplayPrefs();
  const shown = ROWS.filter((row) => prefs[row.key]).map((row) => row.label);

  return (
    <SettingDisclosure
      title="ما يظهر مع النصوص"
      value={shown.length === ROWS.length ? "كل شيء" : `${shown.length} من ${ROWS.length}`}
      help="اختر ما يظهر تلقائياً في الدروس والقصص والقراءة. كلما أطفأت أكثر، تدرّبت ذاكرتك أكثر."
    >
      <ul>
        {ROWS.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-4 border-t border-border py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium leading-6">{row.label}</p>
              <p className="text-[13px] leading-5 text-muted-foreground">{row.desc}</p>
            </div>
            <Switch
              checked={prefs[row.key]}
              onCheckedChange={(on) => update({ [row.key]: on })}
              disabled={row.key === "showTashkil" && !prefs.showArabic}
              aria-label={row.label}
            />
          </li>
        ))}
      </ul>
    </SettingDisclosure>
  );
}
