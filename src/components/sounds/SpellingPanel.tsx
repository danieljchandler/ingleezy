import { type EnglishSound } from "@/data/englishSounds";

interface SpellingPanelProps {
  sound: EnglishSound;
}

/**
 * "How is it written" — the phonics replacement for Hakiya's LetterTracer.
 *
 * Tracing Arabic letter shapes earned its step because the shape itself was
 * the lesson. It doesn't carry over: every learner reaching this journey
 * already writes the Latin alphabet, and English's actual writing problem is
 * the opposite one — the SAME sound is spelled several different ways
 * (/iː/ is "ee", "ea", "e", "ie"...), which is exactly the "deep/opaque
 * orthography" the research behind this journey flags as the thing Arabic's
 * comparatively phonetic script does not prepare a learner for. Spelling
 * errors from Arabic-L1 writers are documented as phonetically PLAUSIBLE —
 * "speek" for "speak" — meaning the learner is decoding correctly and just
 * needs the exceptions named, not more general phonics drilling. This step
 * names them.
 */
export const SpellingPanel = ({ sound }: SpellingPanelProps) => {
  return (
    <div className="space-y-3">
      <p className="text-center text-[15px] leading-7 text-muted-foreground">
        نفس الصوت، أكثر من طريقة كتابة
      </p>
      <div className="border-t border-border">
        {sound.spellings.map((s) => (
          <div
            key={s.grapheme}
            dir="ltr"
            className="flex min-h-16 items-center gap-4 border-b border-border py-3"
          >
            <span
              className="font-english shrink-0 text-2xl font-bold text-foreground min-w-[3.5rem] text-center"
              dir="ltr"
            >
              {s.grapheme}
            </span>
            <span className="font-english text-lg text-muted-foreground" dir="ltr" lang="en">
              {s.example}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
