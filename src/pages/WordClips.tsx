import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { ClipRound } from "@/components/clips/ClipRound";
import { ChunkCoachSheet } from "@/components/practice/ChunkCoachSheet";
import { LoadError } from "@/components/discover/LoadError";
import { Button } from "@/components/ui/button";
import { useWordClips } from "@/hooks/useWordClips";
import { PAGE_HINTS } from "@/lib/pageHints";
import { arCount } from "@/lib/strings";
import { MIN_CLIP_WORDS, SESSION_WORDS, type ClipVideo, type ClipWord } from "@/lib/wordClips";

/** Rounds of words, cut from the list as it was read, so nothing moves under the learner. */
const ClipSession = ({ words, videos }: { words: ClipWord[]; videos: ReadonlyMap<string, ClipVideo> }) => {
  const navigate = useNavigate();
  const [list] = useState(words);
  const [start, setStart] = useState(0);
  const [saved, setSaved] = useState<ClipWord[] | null>(null);
  const [practising, setPractising] = useState<ClipWord | null>(null);
  const more = list.length - (start + SESSION_WORDS) >= MIN_CLIP_WORDS;

  if (!saved) {
    return (
      <ClipRound
        key={start}
        words={list.slice(start, start + SESSION_WORDS)}
        videos={videos}
        onDone={setSaved}
      />
    );
  }

  return (
    <section aria-labelledby="clips-done" className="mx-auto max-w-2xl">
      <h2 id="clips-done" className="font-heading text-title text-foreground">
        انتهت الجولة
      </h2>
      <p className="mt-1 text-body-sm text-muted-foreground">
        {saved.length === 0 ? (
          "لم تحفظ كلمات هذه المرة."
        ) : (
          <>
            <span className="block">
              {arCount(saved.length, {
                one: "كلمة واحدة محفوظة",
                two: "كلمتان محفوظتان",
                few: "كلمات محفوظة",
                many: "كلمة محفوظة",
              })}
            </span>
            <span className="block">ستعود إليك في المراجعة.</span>
          </>
        )}
      </p>
      {saved.length > 0 && (
        <ul className="mt-4 border-t border-border">
          {saved.map((word) => (
            <li key={word.word} className="flex min-h-14 items-center justify-between gap-4 border-b border-border">
              <span dir="ltr" lang="en" className="font-english text-lg font-semibold">
                {word.word}
              </span>
              <span data-no-translate className="flex-1 text-end text-[17px] leading-8">
                {word.meaning}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-11"
                aria-label={`استعمل ${word.word} في جملة`}
                onClick={() => setPractising(word)}
              >
                في جملة
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        {more && (
          <Button
            onClick={() => {
              setStart(start + SESSION_WORDS);
              setSaved(null);
            }}
          >
            جولة أخرى
          </Button>
        )}
        <Button variant={more ? "outline" : "default"} onClick={() => navigate("/review")}>
          راجع كلماتك
        </Button>
        {!more && (
          <Button variant="outline" onClick={() => navigate("/discover")}>
            شاهد مقاطع أخرى
          </Button>
        )}
      </div>
      {practising && (
        <ChunkCoachSheet
          key={practising.word}
          phrase={{ english: practising.word, arabic: practising.meaning, line: practising.moments[0]?.english }}
          onClose={() => setPractising(null)}
        />
      )}
    </section>
  );
};

/** Word Clips: learn a word from the seconds of real clips it was said in. */
const WordClips = () => {
  const navigate = useNavigate();
  const { words, videos, round, isLoading, isError, isFetching, refetch } = useWordClips();

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader section="كلمات" title="كلمات من المقاطع" word="Clips" hint={PAGE_HINTS["clips"]} />
      {isLoading ? (
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">نختار كلماتك…</span>
        </div>
      ) : isError ? (
        <LoadError title="تعذّر تحميل المقاطع" onRetry={() => void refetch()} retrying={isFetching} />
      ) : words.length < MIN_CLIP_WORDS ? (
        <EmptyState
          title="لا كلمات كافية بعد"
          body="نأخذ الكلمات من مقاطع التطبيق، وستظهر هنا كلما أضفنا المزيد. حتى ذلك الحين، احفظ كلمات من أي مقطع تشاهده."
          action={<Button onClick={() => navigate("/discover")}>شاهد المقاطع</Button>}
        />
      ) : (
        <ClipSession key={round} words={words} videos={videos} />
      )}
    </AppShell>
  );
};

export default WordClips;
