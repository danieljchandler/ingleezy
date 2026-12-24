import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { isAlreadySaved, momentFields } from "@/lib/clipMoment";
import { meaningOptions, splitAtWord, type ClipVideo, type ClipWord } from "@/lib/wordClips";
import { ClipMomentPlayer } from "./ClipMomentPlayer";
import { MeaningCheck } from "./MeaningCheck";

interface ClipRoundProps {
  words: ClipWord[];
  videos: ReadonlyMap<string, ClipVideo>;
  /** The words saved in this round, once the last one is done. */
  onDone: (saved: ClipWord[]) => void;
}

/**
 * One round: hear a word in a clip, answer what it meant, keep it.
 *
 * The word is saved with the moment on screen, so its card links back to the
 * second it was heard.
 */
export function ClipRound({ words, videos, onDone }: ClipRoundProps) {
  const [index, setIndex] = useState(0);
  const [momentIndex, setMomentIndex] = useState(0);
  const [checking, setChecking] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [saved, setSaved] = useState<ClipWord[]>([]);
  const addWord = useAddUserVocabulary();

  const current = words[index];
  const moment = current.moments[momentIndex];
  const video = videos.get(moment.videoId);
  const options = useMemo(() => meaningOptions(words, index), [words, index]);
  const [before, word, after] = splitAtWord(moment.english, moment.surface);

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Word Clips",
        summary: "The learner hears one English word inside a few seconds of a real clip, then says what it meant.",
        // The answer stays out of it while it is being asked.
        content: `Word: ${current.word}\nLine: ${moment.english}${checking && picked === null ? "" : `\nMeaning here: ${current.meaning}`}`,
      }),
      [current, moment, checking, picked],
    ),
  );

  // Each word starts at the top: on a phone the last answer was further down.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [index]);

  // On a phone the question, and then its buttons, open under the dock.
  const answers = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (checking) answers.current?.scrollIntoView?.({ block: "nearest" });
  }, [checking, picked]);

  const next = (kept: ClipWord[]) => {
    if (index + 1 >= words.length) {
      onDone(kept);
      return;
    }
    setIndex(index + 1);
    setMomentIndex(0);
    setChecking(false);
    setPicked(null);
  };

  const save = async () => {
    try {
      await addWord.mutateAsync({
        word_english: current.word,
        word_arabic: current.meaning,
        sentence_english: moment.english,
        sentence_text: moment.arabic || undefined,
        source: "discover",
        source_video_id: moment.videoId,
        ...momentFields(video && { id: video.id, title: video.title }, moment.startMs, moment.endMs),
      });
      toast.success("حُفظت في كلماتي");
    } catch (err) {
      if (!isAlreadySaved(err)) {
        toast.error("تعذّر حفظ الكلمة");
        return;
      }
      toast.info("موجودة في كلماتي");
    }
    const kept = [...saved, current];
    setSaved(kept);
    next(kept);
  };

  const position = `${index + 1}/${words.length}`;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="تقدّم الجولة"
          aria-valuemin={0}
          aria-valuemax={words.length}
          aria-valuenow={index + 1}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/15"
        >
          <div className="h-full rounded-full bg-foreground" style={{ width: `${((index + 1) / words.length) * 100}%` }} />
        </div>
        <span dir="ltr" className="font-english text-sm tabular-nums text-muted-foreground">
          {position}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
        {video && <ClipMomentPlayer key={`${moment.videoId}:${moment.startMs}`} video={video} moment={moment} />}

        <div className="min-w-0">
          <p
            dir="ltr"
            lang="en"
            className="text-start font-english text-2xl font-semibold leading-10 text-foreground [overflow-wrap:anywhere] lg:text-[28px] lg:leading-[44px]"
          >
            {before}
            <mark className="rounded-lg bg-accent px-1.5 py-0.5 text-accent-foreground">{word}</mark>
            {after}
          </p>

          {checking ? (
            <div ref={answers} className="mt-5 scroll-mb-36">
              <MeaningCheck
                word={current.word}
                options={options}
                answer={current.meaning}
                picked={picked}
                onPick={setPicked}
              />
              {picked !== null && (
                <div className="mt-3 flex flex-wrap gap-3">
                  <Button className="flex-1" onClick={() => void save()} disabled={addWord.isPending}>
                    احفظ الكلمة وتابع
                  </Button>
                  <Button variant="outline" onClick={() => next(saved)} disabled={addWord.isPending}>
                    تابع دون حفظ
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
              {moment.arabic && (
                <p data-no-translate className="mt-1 text-base leading-8 text-muted-foreground">
                  {moment.arabic}
                </p>
              )}
              <dl className="mt-4 flex flex-wrap items-baseline gap-x-3 border-t border-border pt-4">
                <dt dir="ltr" lang="en" className="font-english text-xl font-semibold leading-9 text-foreground">
                  {current.word}
                </dt>
                <dd data-no-translate className="text-xl leading-9 text-foreground">
                  {current.meaning}
                </dd>
              </dl>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button className="flex-1" onClick={() => setChecking(true)}>
                  اختبر نفسك
                </Button>
                {current.moments.length > 1 && (
                  <Button
                    variant="outline"
                    onClick={() => setMomentIndex((momentIndex + 1) % current.moments.length)}
                  >
                    {`لحظة أخرى (${momentIndex + 1} من ${current.moments.length})`}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
