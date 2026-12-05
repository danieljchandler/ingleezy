import { useId } from "react";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { VOICE_ENGINES, type VoiceEngine } from "../../../supabase/functions/_shared/liveVoiceCore";

/**
 * What the picker shows for each engine the server runs. Keyed on the server's
 * own list so an engine added there fails to compile here until it has a
 * label, instead of rendering as nothing. Ported from Hikaya.
 */
const ENGINE_LABEL: Record<VoiceEngine, { name: string; hint: string }> = {
  gemini: { name: "Gemini Live", hint: "default" },
  realtime: { name: "ChatGPT Realtime", hint: "needs OPENAI_API_KEY" },
};

interface Props {
  value: VoiceEngine;
  onChange: (choice: VoiceEngine) => void;
  className?: string;
}

/**
 * An admin's way to try the other voice engine. Render it for an admin and
 * nobody else: learners get Gemini Live.
 *
 * Logical spacing only (`gap`, `ps`), so it lays out the same in a right-to-left
 * page. Labels are English and kept out of the translation layer: this is staff
 * tooling, not learner copy.
 */
export function VoiceEnginePicker({ value, onChange, className }: Props) {
  const id = useId();
  return (
    <RadioGroup
      aria-label="Voice engine"
      data-no-translate
      value={value}
      onValueChange={(next) => onChange(next as VoiceEngine)}
      className={cn("flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs", className)}
    >
      {VOICE_ENGINES.map((engine) => (
        <div key={engine} className="flex items-center gap-1.5">
          <RadioGroupItem value={engine} id={`${id}-${engine}`} />
          <Label htmlFor={`${id}-${engine}`} className="cursor-pointer text-xs font-normal">
            {ENGINE_LABEL[engine].name}
            <span className="ps-1 text-muted-foreground">({ENGINE_LABEL[engine].hint})</span>
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}
