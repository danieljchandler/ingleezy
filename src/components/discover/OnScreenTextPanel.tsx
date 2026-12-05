import { MonitorPlay } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScreenTextLine } from "@/lib/onScreenText";

interface OnScreenTextPanelProps {
  lines: ScreenTextLine[];
  /** Hidden when the learner has the Arabic help switched off. */
  showTranslations?: boolean;
  /** Jump the player to an overlay's moment, when the player supports it. */
  onSeek?: (seconds: number) => void;
  className?: string;
}

/**
 * The text written on the video, shown above the transcript.
 *
 * Above rather than inside it because it is a different kind of evidence: a
 * POV caption or a title card is the setup a learner needs BEFORE the first
 * spoken line makes sense, and nobody said it. Folding it into the transcript
 * puts words in a speaker's mouth and breaks line-by-line playback, since
 * there is no audio at that timestamp to play. Ported from Hikaya with the
 * direction flipped: the overlay is English, its explanation Arabic.
 */
export const OnScreenTextPanel = ({
  lines,
  showTranslations = true,
  onSeek,
  className,
}: OnScreenTextPanelProps) => {
  if (lines.length === 0) return null;

  return (
    <section
      aria-label="نص على الشاشة"
      className={cn("rounded-[20px] bg-tint-sand/60 px-3 py-2.5", className)}
    >
      <div className="mb-1.5 flex items-center gap-1.5">
        <MonitorPlay className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        <h3 className="text-xs font-semibold text-muted-foreground">نص على الشاشة</h3>
        <span className="font-english text-xs text-muted-foreground/80">({lines.length})</span>
      </div>

      {/* Bounded: the transcript below is the scrolling pane, and a clip with a
          dozen overlays would otherwise push it off a phone screen. */}
      <ul className="max-h-40 space-y-1 overflow-y-auto">
        {lines.map((line) => {
          const seekable = !!onSeek && line.startSeconds !== undefined;
          const english = line.lang === "en";
          const body = (
            <>
              <p
                lang={line.lang}
                dir={english ? "ltr" : "rtl"}
                className={cn("text-base font-medium text-foreground", english ? "font-english" : "font-naskh")}
              >
                {line.text}
              </p>
              {line.translation && showTranslations && (
                <p
                  lang={english ? "ar" : "en"}
                  dir={english ? "rtl" : "ltr"}
                  className={cn("mt-0.5 text-sm text-muted-foreground", !english && "font-english")}
                >
                  {line.translation}
                </p>
              )}
              {line.confidence === "low" && (
                <p className="mt-0.5 text-xs italic text-muted-foreground/80">مقروء جزئيًا</p>
              )}
            </>
          );

          return (
            <li key={line.id}>
              {seekable ? (
                <button
                  type="button"
                  onClick={() => onSeek!(line.startSeconds!)}
                  className="w-full rounded-xl p-2 text-start transition-colors hover:bg-muted/60"
                >
                  {body}
                </button>
              ) : (
                <div className="rounded-xl p-2">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default OnScreenTextPanel;
