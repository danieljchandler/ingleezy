import { forwardRef, useCallback, useState, type ReactNode } from "react";
import { ArrowUp, Loader2, Mic, Square } from "lucide-react";
import { useVoiceAnswer } from "@/hooks/useVoiceAnswer";
import { cn } from "@/lib/utils";

type DictationLanguage = "ar" | "en";

/** The dictation language last chosen on this device. */
const LANGUAGE_KEY = "ingleezy:ask-dictation";

function storedLanguage(): DictationLanguage {
  try {
    return localStorage.getItem(LANGUAGE_KEY) === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

export interface ComposerProps {
  value: string;
  onValueChange: React.Dispatch<React.SetStateAction<string>>;
  onSubmit: () => void;
  placeholder: string;
  label: string;
  /** A reply is on its way: the send key becomes a stop key. */
  busy?: boolean;
  onStop?: () => void;
  onFocus?: () => void;
  sendLabel?: string;
  /** Offer the microphone. */
  dictation?: boolean;
  /** Which language the microphone listens for, when the moment decides it (a scene is in English). */
  dictationLanguage?: DictationLanguage;
  /** "page" is the tall box that opens an Ask page. */
  size?: "bar" | "page";
  maxLength?: number;
  /** A line under the text, inside the box. */
  children?: ReactNode;
}

const KEY =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

/**
 * The one box a learner asks in: text, the microphone, and one key that sends
 * and, while a reply is coming, stops it.
 *
 * Speech lands in the box rather than being sent, so a misheard word can be
 * fixed first. The language key beside the microphone says what it listens
 * for, because a learner asks in Arabic and quotes in English.
 */
export const Composer = forwardRef<HTMLTextAreaElement, ComposerProps>(function Composer(
  {
    value,
    onValueChange,
    onSubmit,
    placeholder,
    label,
    busy = false,
    onStop,
    onFocus,
    sendLabel = "أرسل",
    dictation = true,
    dictationLanguage,
    size = "bar",
    maxLength = 4000,
    children,
  },
  ref,
) {
  const [chosen, setChosen] = useState<DictationLanguage>(storedLanguage);
  const language = dictationLanguage ?? chosen;
  const voice = useVoiceAnswer(
    useCallback((text: string) => onValueChange((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text)), [onValueChange]),
    language,
  );
  const canSend = !!value.trim() && !busy;

  const switchLanguage = () => {
    const next = language === "ar" ? "en" : "ar";
    setChosen(next);
    try {
      localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // Private mode: the choice lasts until the page is left.
    }
  };

  return (
    <div className="rounded-[28px] border border-input bg-card p-2 focus-within:border-foreground/60">
      <textarea
        ref={ref}
        // Empty, it takes the page's direction, or an Arabic placeholder reads from the left.
        dir={value ? "auto" : undefined}
        value={value}
        rows={size === "page" ? 4 : 1}
        maxLength={maxLength}
        onChange={(e) => onValueChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={(e) => {
          // isComposing: Enter that only accepts a keyboard suggestion.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (canSend) onSubmit();
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        className={cn(
          // 16px, or iOS zooms the page when the box takes focus.
          "block w-full resize-none bg-transparent px-3 text-base leading-7 text-foreground [field-sizing:content] placeholder:text-start placeholder:text-muted-foreground focus:outline-none",
          size === "page" ? "max-h-72 min-h-[7.5rem] py-2" : "max-h-32 min-h-10 py-1.5",
        )}
      />
      {children && <div className="px-3 pb-1 text-xs leading-5 text-muted-foreground">{children}</div>}
      <div className="flex items-center gap-1">
        {dictation && (
          <>
            <button
              type="button"
              aria-label={voice.recording ? "أوقف التسجيل" : "اسأل بصوتك"}
              aria-pressed={voice.recording}
              disabled={voice.transcribing || busy}
              onClick={voice.recording ? voice.stop : voice.start}
              className={cn(KEY, voice.recording ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted")}
            >
              {voice.transcribing ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              ) : voice.recording ? (
                <Square className="h-4 w-4 fill-current" aria-hidden />
              ) : (
                <Mic className="h-5 w-5" aria-hidden />
              )}
            </button>
            {!dictationLanguage && (
              <button
                type="button"
                onClick={switchLanguage}
                disabled={voice.recording || voice.transcribing}
                aria-label={language === "ar" ? "الميكروفون يسمع العربية، بدّله إلى الإنجليزية" : "الميكروفون يسمع الإنجليزية، بدّله إلى العربية"}
                className={cn(KEY, "text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground")}
              >
                <span data-no-translate aria-hidden>
                  {language === "ar" ? "ع" : "EN"}
                </span>
              </button>
            )}
            {(voice.recording || voice.transcribing) && (
              <span role="status" className="text-xs text-muted-foreground">
                {voice.recording ? "أستمع…" : "أكتب ما قلته…"}
              </span>
            )}
          </>
        )}
        {busy && onStop ? (
          <button type="button" onClick={onStop} aria-label="أوقف الرد" className={cn(KEY, "ms-auto bg-primary text-primary-foreground")}>
            <Square className="h-4 w-4 fill-current" aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            aria-label={sendLabel}
            className={cn(KEY, "ms-auto bg-accent text-accent-foreground disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100")}
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ArrowUp className="h-5 w-5" aria-hidden />}
          </button>
        )}
      </div>
    </div>
  );
});
