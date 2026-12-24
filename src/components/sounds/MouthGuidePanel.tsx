import { type EnglishSound } from "@/data/englishSounds";

interface MouthGuidePanelProps {
  sound: EnglishSound;
}

/**
 * Articulation guide — the phonics replacement for Hakiya's FourFacesPanel.
 *
 * Arabic letters change SHAPE by position in a word, which is what
 * FourFacesPanel showed. English sounds don't do that; what an English sound
 * has that needs the same kind of explicit, visual walkthrough is where the
 * tongue/lips/teeth go and whether the throat vibrates — the two facts that
 * TESOL's own Arabic-speaker pronunciation guidance leads with, because
 * showing *where* the voicing happens is what turns "I can't hear the
 * difference" into "I can feel the difference".
 *
 * `sound.mouth_ar` is place-and-manner only (tongue/lip/teeth position); the
 * voicing hand-on-throat line is generated once here from `voiced` rather
 * than repeated in all 28 data entries.
 */
export const MouthGuidePanel = ({ sound }: MouthGuidePanelProps) => {
  return (
    <div className="space-y-4">
      <div className="rounded-[28px] bg-card p-5 space-y-2">
        <p className="text-[13px] font-semibold text-muted-foreground">
          كيف تشكّل الصوت
        </p>
        <p className="text-[17px] leading-8 text-foreground">{sound.mouth_ar}</p>
      </div>

      {sound.voiced !== undefined && (
        <div className="rounded-[28px] bg-card p-5 space-y-2">
          <p className="text-[13px] font-semibold text-muted-foreground">
            جرّب: ضع يدك على حلقك
          </p>
          <p className="text-[17px] leading-8 text-foreground">
            انطق الصوت وأنت تلمس حلقك.{" "}
            {sound.voiced
              ? "يجب أن تشعر باهتزاز واضح — هذا صوت مجهور."
              : "يجب ألا تشعر بأي اهتزاز — هذا صوت مهموس، هواء فقط."}
          </p>
        </div>
      )}

      <div className="rounded-[28px] bg-primary p-5 text-primary-foreground space-y-2">
        <p className="text-[13px] font-semibold text-primary-foreground/80">
          فخ شائع لمتحدثي العربية
        </p>
        <p className="text-[17px] leading-8">{sound.interference_ar}</p>
      </div>
    </div>
  );
};
