import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Pause, Play, SkipBack, SkipForward, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { ChevronBack } from "@/components/shared/DirectionalIcon";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { MarkUnknownsToggle } from "@/components/shared/MarkUnknownsToggle";
import { ReaderTools } from "@/components/shared/ReaderTools";
import { SaveUnknownsBar } from "@/components/shared/SaveUnknownsBar";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { TranslationPair } from "@/components/shared/TranslationPair";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { MarkUnknownsProvider } from "@/contexts/MarkUnknownsContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSaveTappedWord } from "@/hooks/useSaveTappedWord";
import { supabase } from "@/integrations/supabase/client";
import { englishSpeechUrl } from "@/lib/englishSpeech";
import { useReaderSize } from "@/lib/readerSize";
import { cn } from "@/lib/utils";
import { dialectName, difficultyName } from "@/lib/watch";

const useStory = (id: string | undefined) =>
  useQuery({
    queryKey: ["reading-library-story", id],
    queryFn: async () => {
      // maybeSingle: a story that is gone is an answer, not an error.
      const { data, error } = await supabase.from("authentic_stories").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: Boolean(id),
  });

const useStoryLines = (storyId: string | undefined) =>
  useQuery({
    queryKey: ["reading-library-lines", storyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("authentic_story_lines")
        .select("*")
        .eq("story_id", storyId!)
        .order("line_index", { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: Boolean(storyId),
  });

type StorySegment = { image_url?: string; url?: string };

const LICENSES: Record<string, string> = {
  public_domain: "Public domain",
  cc0: "Public domain (CC0)",
  cc_by: "CC BY",
  cc_by_sa: "CC BY-SA",
};

/**
 * One library text, read line by line with the learner's dialect beside it.
 *
 * The English is always on show, because it is the text; the only thing a
 * switch can hide is the Arabic. That starts on: a learner who opens a story
 * and sees only English has no way to know the help is there.
 */
const Reader = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const storyQuery = useStory(id);
  const linesQuery = useStoryLines(id);
  const story = storyQuery.data;
  const lines = useMemo(() => linesQuery.data ?? [], [linesQuery.data]);
  const saveWord = useSaveTappedWord("reading-library");
  const { className: sizeClass } = useReaderSize();
  useDocumentTitle(story?.title ? `${story.title} — مكتبة القراءة` : "مكتبة القراءة");

  const [showArabic, setShowArabic] = useState(true);
  const [current, setCurrent] = useState(0);
  const [playback, setPlayback] = useState<"idle" | "loading" | "playing">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Bumped by every start and stop, so a voice that arrives late is dropped. */
  const run = useRef(0);
  const lineRefs = useRef<(HTMLLIElement | null)[]>([]);

  const scenes = useMemo(
    () =>
      Array.isArray(story?.story_video_segments)
        ? (story.story_video_segments as unknown as (StorySegment | null)[]).flatMap((s) => s?.image_url || s?.url || [])
        : [],
    [story?.story_video_segments],
  );
  const scene = scenes[Math.min(scenes.length - 1, Math.floor((current / Math.max(1, lines.length)) * scenes.length))];
  const focused = lines[current];

  const stop = useCallback(() => {
    run.current += 1;
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayback("idle");
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
      audioRef.current?.pause();
    },
    [],
  );

  /** Read from a line to the end, or only that line. Its recording first, the model voice without one. */
  const play = useCallback(
    async (index: number, onward: boolean) => {
      const line = lines[index];
      if (!line) return;
      audioRef.current?.pause();
      const mine = ++run.current;
      setCurrent(index);
      setPlayback("loading");
      try {
        const url = line.audio_url || (await englishSpeechUrl(line.english ?? ""));
        if (run.current !== mine) return;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          if (run.current !== mine) return;
          if (onward && index + 1 < lines.length) void play(index + 1, true);
          else setPlayback("idle");
        };
        setPlayback("playing");
        lineRefs.current[index]?.scrollIntoView({ behavior: "smooth", block: "center" });
        await audio.play();
      } catch {
        if (run.current !== mine) return;
        setPlayback("idle");
        toast.error("تعذّر تشغيل الصوت");
      }
    },
    [lines],
  );

  usePageAiContext(
    useMemo(
      () =>
        story && focused
          ? {
              kind: "story" as const,
              title: story.title,
              summary: "Reading a text from the reading library, line by line.",
              content: `Current line: ${focused.english}\n\nWhole text: ${lines.map((l) => l.english).join(" ").slice(0, 3000)}`,
            }
          : null,
      [story, focused, lines],
    ),
  );

  const back = (
    <Link to="/reading-library" className="inline-flex items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
      <ChevronBack className="h-3.5 w-3.5" aria-hidden />
      مكتبة القراءة
    </Link>
  );

  if (storyQuery.isError || linesQuery.isError) {
    return (
      <AppShell>
        <LoadFailed
          title="تعذّر تحميل القصة"
          onRetry={() => {
            void storyQuery.refetch();
            void linesQuery.refetch();
          }}
        />
      </AppShell>
    );
  }
  if (storyQuery.isLoading || linesQuery.isLoading) {
    return (
      <AppShell wide>
        <PageHeader section={back} title="مكتبة القراءة" />
        <RowsLoading rows={6} />
      </AppShell>
    );
  }
  if (!story) {
    return (
      <AppShell>
        <EmptyState
          title="لم نجد القصة"
          body="ربما أُزيلت من المكتبة."
          action={<Button onClick={() => navigate("/reading-library")}>العودة إلى المكتبة</Button>}
        />
      </AppShell>
    );
  }

  return (
    <>
      <AppShell wide>
        <div className="mb-3 empty:hidden"><PageCorner /></div>
        <PageHeader
          section={back}
          meta={[difficultyName(story.difficulty), dialectName(story.dialect)].filter(Boolean).join(" · ")}
          title={<span data-no-translate dir="ltr" lang="en" className="font-english">{story.title}</span>}
          subtitle={story.title_arabic && <span data-no-translate>{story.title_arabic}</span>}
          className="mb-3"
        />

        <div className={cn(scenes.length > 0 && "lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-10")}>
          {scenes.length > 0 && (
            <div className="mb-4 lg:sticky lg:top-6">
              <img src={scene} alt="" className="aspect-video w-full rounded-3xl bg-muted object-cover" />
              {focused && (
                <div data-no-translate className="pt-3 text-center">
                  <p dir="ltr" lang="en" className={cn("font-english font-semibold", sizeClass)}>{focused.english}</p>
                  {showArabic && focused.arabic && (
                    <p dir="rtl" lang="ar" className="font-arabic text-sm leading-6 text-muted-foreground">{focused.arabic}</p>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <ReaderTools arabic={showArabic} onArabic={setShowArabic}>
              <MarkUnknownsToggle />
            </ReaderTools>

            {lines.length === 0 ? (
              <EmptyState variant="inline" title="لا سطور في هذا النص بعد" />
            ) : (
              <>
                {/* The player stays in reach while the text scrolls under it.
                    Left to right in both languages, like every transport bar. */}
                <div className="sticky top-0 z-10 -mx-4 bg-background px-4 py-2 sm:mx-0 sm:px-0">
                  <div dir="ltr" className="flex items-center gap-1">
                    <Button
                      size="icon"
                      onClick={() => (playback === "idle" ? void play(current, true) : stop())}
                      aria-label={playback === "idle" ? "اسمع النص" : "أوقف القراءة"}
                    >
                      {playback === "loading" ? <Loader2 className="animate-spin" /> : playback === "playing" ? <Pause /> : <Play />}
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="السطر السابق" disabled={current === 0} onClick={() => void play(current - 1, true)}>
                      <SkipBack />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="السطر التالي" disabled={current >= lines.length - 1} onClick={() => void play(current + 1, true)}>
                      <SkipForward />
                    </Button>
                    <div aria-hidden className="mx-2 h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/15">
                      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((current + 1) / lines.length) * 100}%` }} />
                    </div>
                    <span className="text-[13px] tabular-nums text-muted-foreground">
                      {current + 1} / {lines.length}
                    </span>
                  </div>
                </div>

                <ol>
                  {lines.map((line, i) => {
                    const sounding = playback !== "idle" && i === current;
                    return (
                      <li
                        key={line.id}
                        ref={(el) => {
                          lineRefs.current[i] = el;
                        }}
                        aria-current={sounding || undefined}
                        className={cn(
                          "scroll-mt-20 border-b border-border py-3 transition-colors",
                          sounding && "-mx-3 rounded-2xl border-transparent bg-card px-3",
                        )}
                      >
                        <p dir="ltr" lang="en" data-no-translate className={cn("font-english", sizeClass)}>
                          <TappableEnglishText
                            text={line.english ?? ""}
                            sentenceArabic={line.arabic ?? undefined}
                            source="reading-library"
                            onSaveWord={saveWord}
                          />
                        </p>
                        {showArabic && line.arabic && (
                          <TranslationPair variant="compact" literal={line.literal_arabic} natural={line.arabic} className="mt-1" />
                        )}
                        <div className="mt-1 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => (sounding ? stop() : void play(i, false))}
                            aria-label={sounding ? "أوقف الصوت" : `استمع إلى السطر ${i + 1}`}
                            className="-ms-3 grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {sounding && playback === "loading" ? (
                              <Loader2 className="h-5 w-5 animate-spin" />
                            ) : sounding ? (
                              <Pause className="h-5 w-5" />
                            ) : (
                              <Volume2 className="h-5 w-5" />
                            )}
                          </button>
                          <AskAISentence arabic={line.arabic ?? ""} english={line.english ?? undefined} variant="chip" />
                        </div>
                      </li>
                    );
                  })}
                </ol>

                <div className="mt-6 flex flex-col gap-2 sm:flex-row [&>*]:flex-1">
                  <Button variant="outline" onClick={() => navigate("/review")}>راجع كلماتك</Button>
                  <Button onClick={() => navigate("/reading-library")}>اختر نصاً آخر</Button>
                </div>
              </>
            )}

            {/* These are other people's writing: say whose. */}
            <dl className="mt-8 space-y-1 text-[13px] leading-6 text-muted-foreground">
              {[
                ["الكاتب", story.author, story.author_arabic],
                ["المصدر", story.source_name],
                ["الترخيص", story.license && (LICENSES[story.license.toLowerCase()] ?? story.license)],
              ].map(([label, value, arabic]) =>
                value ? (
                  <div key={label} className="flex flex-wrap gap-x-2">
                    <dt>{label}</dt>
                    <dd dir="ltr" data-no-translate className="font-english text-foreground">{value}</dd>
                    {arabic && <dd data-no-translate>{arabic}</dd>}
                  </div>
                ) : null,
              )}
            </dl>
          </div>
        </div>
      </AppShell>
      <SaveUnknownsBar source="reading-library" />
    </>
  );
};

const ReadingLibraryStory = () => (
  <MarkUnknownsProvider>
    <Reader />
  </MarkUnknownsProvider>
);

export default ReadingLibraryStory;
