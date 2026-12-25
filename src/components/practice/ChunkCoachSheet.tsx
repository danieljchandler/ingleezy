import { useState } from "react";
import { Check, Loader2, Mic, Square } from "lucide-react";
import { LevelMeter } from "@/components/pronunciation/LevelMeter";
import { ListenButton } from "@/components/shared/ListenButton";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useDialect } from "@/contexts/DialectContext";
import { useAzurePronunciation } from "@/hooks/useAzurePronunciation";
import { useMonologueRecorder } from "@/hooks/useMonologueRecorder";
import { useUserLevel } from "@/hooks/useUserLevel";
import { blobToBase64 } from "@/lib/blobToBase64";
import { callLearnerTool, LearnerToolError } from "@/lib/learnerTools";

export interface PracticePhrase {
  english: string;
  arabic?: string;
  /** The line it was heard in. */
  line?: string;
}

interface CoachAnswer {
  transcript: string;
  used: boolean;
  understandable: boolean;
  verdict_ar: string;
  better: string | null;
  better_ar: string | null;
  note_ar: string | null;
}

const REPEAT_MS = 8_000;
const SENTENCE_MS = 20_000;
/** At this score a listener would not stumble on the phrase. */
const CLEAR_SCORE = 75;

/**
 * One phrase from a clip, made the learner's own: hear it, say it, then use it
 * in a sentence and get one short correction.
 *
 * Mount it only while a phrase is being practised, keyed by the phrase.
 */
export function ChunkCoachSheet({ phrase, onClose }: { phrase: PracticePhrase; onClose: () => void }) {
  const { activeDialect } = useDialect();
  const { placementLevel } = useUserLevel();
  const recorder = useMonologueRecorder();
  const pronunciation = useAzurePronunciation();
  const [recording, setRecording] = useState<"repeat" | "sentence" | null>(null);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<CoachAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const record = (what: "repeat" | "sentence", maxDurationMs: number, onBlob: (blob: Blob) => void) => {
    setProblem(null);
    setRecording(what);
    void recorder.start({
      maxDurationMs,
      onComplete: (blob) => {
        setRecording(null);
        if (blob) onBlob(blob);
        else setProblem("لم نسمعك. اقترب من الميكروفون وحاول مرة أخرى.");
      },
    });
  };

  const ask = async (said: { text: string } | { audioBase64: string; mimeType: string }) => {
    setAsking(true);
    setProblem(null);
    try {
      setAnswer(
        await callLearnerTool<CoachAnswer>("chunk_coach", {
          phrase: phrase.english,
          meaning: phrase.arabic,
          line: phrase.line,
          dialect: activeDialect,
          cefr: placementLevel ?? undefined,
          ...said,
        }),
      );
    } catch (err) {
      console.error(err);
      setProblem(err instanceof LearnerToolError ? err.message : "تعذّر جلب الملاحظات. حاول مرة أخرى.");
    } finally {
      setAsking(false);
    }
  };

  const busy = recorder.isRecording || asking || pronunciation.isLoading;
  const score = pronunciation.result ? Math.round(pronunciation.result.overall) : null;
  const stop = (
    <div className="w-full">
      <LevelMeter level={recorder.level} />
      <Button className="mt-3" onClick={() => recorder.stop()}>
        <Square className="h-4 w-4 fill-current" aria-hidden />
        أوقف التسجيل
      </Button>
    </div>
  );

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto">
        <div className="mx-auto max-w-2xl pb-4">
          <div>
            <SheetTitle className="pr-10 text-[15px] font-normal leading-7 text-muted-foreground">اجعل العبارة لك</SheetTitle>
            <p dir="ltr" lang="en" className="font-english text-3xl font-bold leading-tight">
              {phrase.english}
            </p>
            <SheetDescription data-no-translate className="text-lg leading-8 text-foreground">
              {phrase.arabic}
            </SheetDescription>
          </div>

          <section aria-labelledby="coach-say" className="mt-6">
            <h3 id="coach-say" className="text-subtitle font-semibold">
              اسمعها ثم قلها
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {recording === "repeat" && recorder.isRecording ? (
                stop
              ) : (
                <>
                  <ListenButton text={phrase.english} disabled={busy} />
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      record("repeat", REPEAT_MS, (blob) => void pronunciation.assess(blob, phrase.english, "en-US", activeDialect))
                    }
                  >
                    {pronunciation.isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Mic className="h-4 w-4" aria-hidden />
                    )}
                    قلها أنت
                  </Button>
                </>
              )}
            </div>
            <p role="status" className="mt-2 text-[15px] leading-7">
              {score !== null &&
                (score >= CLEAR_SCORE ? `نطقك واضح: ${score} من 100` : `${score} من 100. اسمعها مرة أخرى ثم أعدها.`)}
              {pronunciation.error && "تعذّر تقييم نطقك. يمكنك أن تكمل."}
            </p>
          </section>

          <section aria-labelledby="coach-use" className="mt-6 border-t border-border pt-5">
            <h3 id="coach-use" className="text-subtitle font-semibold">
              استعملها في جملة من تأليفك
            </h3>
            {answer ? (
              <div className="mt-3">
                <p className="flex items-start gap-2 text-lg leading-8">
                  {answer.used && answer.understandable && (
                    <Check className="mt-1.5 h-5 w-5 shrink-0 text-success-ink" aria-hidden />
                  )}
                  <span data-no-translate>{answer.verdict_ar}</span>
                </p>
                <div dir="ltr" lang="en" className="mt-2 font-english text-lg leading-8">
                  <p className={answer.better ? "text-muted-foreground" : "font-semibold"}>{answer.transcript}</p>
                  {answer.better && <p className="font-semibold">{answer.better}</p>}
                </div>
                {answer.better_ar && (
                  <p data-no-translate className="text-[15px] leading-7 text-muted-foreground">
                    {answer.better_ar}
                  </p>
                )}
                {!answer.used && <p className="mt-2 text-[15px] leading-7">لم تستعمل العبارة نفسها هذه المرة.</p>}
                {answer.note_ar && (
                  <p data-no-translate className="mt-2 rounded-2xl bg-muted px-4 py-3 text-[15px] leading-7">
                    {answer.note_ar}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    onClick={() => {
                      setAnswer(null);
                      setText("");
                    }}
                  >
                    جملة أخرى
                  </Button>
                  {answer.better && <ListenButton text={answer.better} />}
                  <Button variant="outline" onClick={onClose}>
                    انتهيت
                  </Button>
                </div>
              </div>
            ) : recording === "sentence" && recorder.isRecording ? (
              <div className="mt-3">{stop}</div>
            ) : (
              <form
                className="mt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask({ text: text.trim() });
                }}
              >
                <Textarea
                  dir="ltr"
                  lang="en"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={300}
                  rows={2}
                  disabled={busy}
                  aria-label="جملتك بالإنجليزية"
                  className="font-english text-lg"
                />
                <div className="mt-3 flex flex-wrap gap-3">
                  <Button type="submit" disabled={busy || !/[A-Za-z]/.test(text)}>
                    {asking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    صحّح جملتي
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      record("sentence", SENTENCE_MS, (blob) => {
                        void blobToBase64(blob).then((audioBase64) => ask({ audioBase64, mimeType: blob.type }));
                      })
                    }
                  >
                    <Mic className="h-4 w-4" aria-hidden />
                    قل جملتك
                  </Button>
                </div>
              </form>
            )}
            {(problem || recorder.failed) && (
              <p role="alert" className="mt-3 text-[15px] leading-7">
                {problem ?? "تعذّر تشغيل الميكروفون. اسمح به من إعدادات المتصفح، أو اكتب جملتك."}
              </p>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
