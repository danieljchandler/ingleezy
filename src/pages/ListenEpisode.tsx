import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Loader2, Pause, Play, Plus, RotateCcw, RotateCw, Trash2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { LoadError } from "@/components/discover/LoadError";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { IconBack } from "@/components/shared/DirectionalIcon";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useDisplayPrefs } from "@/hooks/useDisplayPrefs";
import {
  useDeleteListenEpisode, useGenerateListenLineAudio, useIncrementPlayCount, useListenEpisode, useRetryListenAudio,
} from "@/hooks/useListen";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { arabicMessage } from "@/lib/arabicMessage";
import { FORMAT_META, LENGTH_META } from "@/lib/listenLabels";
import { formatClock, lineIndexAt, lineStartTimes } from "@/lib/listenSync";
import { cn } from "@/lib/utils";
import { dialectName, nextSpeed } from "@/lib/watch";

const SKIP_SECONDS = 10;

const ListenEpisode = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: episode, isLoading, isError, isFetching, refetch } = useListenEpisode(id);
  const { prefs } = useDisplayPrefs();
  // Null until the learner touches the switch, so their saved preference shows first.
  const [meaningChoice, setMeaningChoice] = useState<boolean | null>(null);
  const showMeaning = meaningChoice ?? prefs?.showEnglish ?? false;
  const [showText, setShowText] = useState(true);
  const lineAudio = useGenerateListenLineAudio();
  const incrementPlay = useIncrementPlayCount();
  const addVocab = useAddUserVocabulary();
  const deleteEp = useDeleteListenEpisode();
  const retryAudio = useRetryListenAudio();

  // One player at a time: a line's own clip, or the whole recording.
  const lineRef = useRef<HTMLAudioElement | null>(null);
  const fullRef = useRef<HTMLAudioElement | null>(null);
  const [loadingLine, setLoadingLine] = useState<number | null>(null);
  const [playingLine, setPlayingLine] = useState<number | null>(null);
  const [isPlayingFull, setIsPlayingFull] = useState(false);
  const [clock, setClock] = useState(0);
  const [length, setLength] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [addedVocab, setAddedVocab] = useState<Set<string>>(new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const incrementedRef = useRef(false);

  useEffect(() => {
    if (episode && !incrementedRef.current) {
      incrementedRef.current = true;
      incrementPlay.mutate(episode.id);
    }
  }, [episode, incrementPlay]);

  // The voice stops with the page.
  useEffect(
    () => () => {
      lineRef.current?.pause();
      fullRef.current?.pause();
    },
    [],
  );

  const starts = useMemo(
    () => lineStartTimes(episode?.line_durations, episode?.script.length ?? 0),
    [episode?.line_durations, episode?.script.length],
  );
  const activeLine = isPlayingFull ? lineIndexAt(starts, clock) : playingLine;

  if (isLoading) {
    return (
      <AppShell>
        <div role="status" className="flex justify-center pt-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">جارٍ التحميل…</span>
        </div>
      </AppShell>
    );
  }
  if (!episode) {
    return (
      <AppShell>
        {isError ? (
          <LoadError title="تعذّر تحميل الحلقة" onRetry={() => void refetch()} retrying={isFetching} />
        ) : (
          <EmptyState
            title="لم نجد الحلقة."
            body="ربما حذفها صاحبها."
            action={<Button onClick={() => navigate("/listen")}>العودة إلى المكتبة</Button>}
          />
        )}
      </AppShell>
    );
  }

  const playLine = async (lineIndex: number) => {
    setLoadingLine(lineIndex);
    try {
      const url = await lineAudio.mutateAsync({ episodeId: episode.id, lineIndex });
      lineRef.current?.pause();
      fullRef.current?.pause();
      const a = new Audio(url);
      a.playbackRate = speed;
      lineRef.current = a;
      const finished = () => setPlayingLine((line) => (line === lineIndex ? null : line));
      a.onended = finished;
      a.onpause = finished;
      setPlayingLine(lineIndex);
      await a.play();
    } catch (e) {
      console.error(e);
      setPlayingLine(null);
      toast.error(arabicMessage(e, "تعذّر تشغيل السطر"));
    } finally {
      setLoadingLine(null);
    }
  };

  const togglePlayFull = async () => {
    const a = fullRef.current;
    if (!a) return;
    if (!a.paused) {
      a.pause();
      return;
    }
    lineRef.current?.pause();
    a.playbackRate = speed;
    try {
      await a.play();
    } catch (e) {
      console.error(e);
      toast.error("تعذّر التشغيل");
    }
  };

  const seekTo = (seconds: number) => {
    const a = fullRef.current;
    if (!a) return;
    a.currentTime = Math.max(0, seconds);
    setClock(a.currentTime);
  };

  const changeSpeed = () => {
    const next = nextSpeed(speed);
    setSpeed(next);
    if (fullRef.current) fullRef.current.playbackRate = next;
    if (lineRef.current) lineRef.current.playbackRate = next;
  };

  /** True once the word is in the deck, whether it was already there or not. */
  const addOneVocab = async (v: { arabic: string; english: string }): Promise<boolean> => {
    if (addedVocab.has(v.arabic)) return true;
    try {
      await addVocab.mutateAsync({
        word_arabic: v.arabic,
        word_english: v.english,
        source: "listen",
        dialect: episode.dialect,
      });
    } catch (e) {
      if (!(e instanceof Error && e.message.includes("موجودة"))) {
        toast.error(arabicMessage(e, "تعذّرت إضافتها"));
        return false;
      }
    }
    setAddedVocab((s) => new Set(s).add(v.arabic));
    return true;
  };

  const addAllVocab = async () => {
    for (const v of episode.key_vocabulary) if (!(await addOneVocab(v))) return;
    toast.success("أُضيفت الكلمات إلى رزمتك");
  };

  const confirmDelete = async () => {
    setConfirmDeleteOpen(false);
    try {
      await deleteEp.mutateAsync(episode.id);
      navigate("/listen");
    } catch (e) {
      console.error(e);
      toast.error("لم تُحذف الحلقة. حاول مرة أخرى.");
    }
  };

  const isOwner = user?.id === episode.creator_id;
  const allAdded = episode.key_vocabulary.every((v) => addedVocab.has(v.arabic));

  return (
    <AppShell wide>
      <Button variant="ghost" onClick={() => navigate("/listen")} className="-ms-3 mb-2">
        <IconBack className="h-4 w-4" />
        العودة إلى المكتبة
      </Button>
      <PageHeader
        section={FORMAT_META[episode.format]?.label ?? episode.format}
        meta={`${LENGTH_META[episode.length_bucket]?.label ?? episode.length_bucket} · ${dialectName(episode.dialect)}`}
        title={
          <span dir="ltr" lang="en" data-no-translate className="font-english">
            {episode.title}
          </span>
        }
        subtitle={episode.summary ?? undefined}
      />

      <div className="grid gap-8 lg:grid-cols-[2fr_3fr] lg:items-start">
        <div className="space-y-4 lg:sticky lg:top-6">
          {episode.audio_mode === "full" && episode.audio_status === "pending" && !episode.full_audio_url && (
            <p role="status" className="flex items-center gap-3 rounded-[28px] bg-card p-5 text-[15px] leading-7">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden />
              جارٍ تسجيل الأصوات… اقرأ النص أو شغّل السطور حتى تجهز.
            </p>
          )}
          {episode.audio_mode === "full" && episode.audio_status === "failed" && (
            <div className="rounded-[28px] bg-card p-5">
              <p className="text-[15px] leading-7">لم يعمل الصوت، ويمكنك تشغيل كل سطر بالضغط عليه.</p>
              {isOwner && (
                <Button
                  variant="outline"
                  className="mt-3"
                  disabled={retryAudio.isPending}
                  onClick={() =>
                    retryAudio.mutate(episode.id, { onError: () => toast.error("لم يبدأ التسجيل. حاول لاحقاً.") })
                  }
                >
                  سجّلها من جديد
                </Button>
              )}
            </div>
          )}
          {episode.full_audio_url && (
            <section aria-label="المشغّل" className="rounded-[28px] bg-accent p-5 text-accent-foreground">
              <audio
                ref={fullRef}
                src={episode.full_audio_url}
                preload="none"
                onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
                onTimeUpdate={(e) => setClock(e.currentTarget.currentTime)}
                onPlay={() => setIsPlayingFull(true)}
                onPause={() => setIsPlayingFull(false)}
                onEnded={() => setIsPlayingFull(false)}
              />
              {/* Time runs left to right here, as on every player. */}
              <div dir="ltr">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(Number.isFinite(length) && length > 0 ? length : (episode.duration_seconds ?? 1)))}
                  value={Math.floor(clock)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="موضع التشغيل"
                  aria-valuetext={formatClock(clock)}
                  className="h-11 w-full accent-accent-foreground"
                />
                <div className="flex justify-between text-[13px] tabular-nums">
                  <span>{formatClock(clock)}</span>
                  <span>{formatClock(Number.isFinite(length) && length > 0 ? length : (episode.duration_seconds ?? 0))}</span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={changeSpeed}
                    aria-label={`السرعة ${speed}×`}
                    className="grid h-12 w-14 place-items-center rounded-full text-[15px] font-semibold tabular-nums hover:bg-accent-foreground/10"
                  >
                    {speed}×
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(clock - SKIP_SECONDS)}
                    aria-label={`ارجع ${SKIP_SECONDS} ثوانٍ`}
                    className="grid h-12 w-12 place-items-center rounded-full hover:bg-accent-foreground/10"
                  >
                    <RotateCcw className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePlayFull()}
                    aria-label={isPlayingFull ? "أوقف الحلقة" : "شغّل الحلقة كاملة"}
                    className="grid h-16 w-16 place-items-center rounded-full bg-accent-foreground text-accent transition-transform active:scale-95"
                  >
                    {isPlayingFull ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(clock + SKIP_SECONDS)}
                    aria-label={`تقدّم ${SKIP_SECONDS} ثوانٍ`}
                    className="grid h-12 w-12 place-items-center rounded-full hover:bg-accent-foreground/10"
                  >
                    <RotateCw className="h-6 w-6" />
                  </button>
                  <span className="w-14" aria-hidden />
                </div>
              </div>
            </section>
          )}

          <div className="border-t border-border">
            <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-b border-border">
              <span className="text-[15px] font-semibold">النص الإنجليزي</span>
              <Switch checked={showText} onCheckedChange={setShowText} />
            </label>
            <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-b border-border">
              <span className="text-[15px] font-semibold">المعنى</span>
              <Switch checked={showMeaning} onCheckedChange={setMeaningChoice} />
            </label>
          </div>
          {!showText && (
            <p className="text-[15px] leading-7 text-muted-foreground">اسمع أولاً، ثم أظهر النص وتأكّد مما فهمت.</p>
          )}
        </div>

        <div className="space-y-10">
          <section aria-label="نص الحلقة" className="border-t border-border">
            {episode.script.map((line, i) => (
              <div
                key={i}
                aria-current={activeLine === i ? "true" : undefined}
                className={cn(
                  "flex items-start gap-3 border-b border-border py-4 transition-colors",
                  activeLine === i && "border-foreground",
                )}
              >
                <Button
                  size="icon"
                  variant={activeLine === i ? "default" : "outline"}
                  className="shrink-0"
                  onClick={() => void playLine(i)}
                  disabled={loadingLine !== null}
                  aria-label="شغّل السطر"
                >
                  {loadingLine === i ? <Loader2 className="h-4 w-4 animate-spin" /> : <Volume2 className="h-4 w-4" />}
                </Button>
                <div className="min-w-0 flex-1">
                  <p dir="auto" data-no-translate className="text-[13px] font-semibold leading-5 text-muted-foreground">
                    {line.speaker}
                  </p>
                  {showText && (
                    <p dir="ltr" lang="en" className="font-english text-lg leading-8">
                      <TappableEnglishText text={line.english ?? ""} sentenceArabic={line.arabic} source="listen" />
                    </p>
                  )}
                  {showMeaning && line.arabic && (
                    <div data-no-translate className="mt-1">
                      <p className="text-[15px] leading-7 text-muted-foreground">{line.arabic}</p>
                      {line.literal && <p className="text-[13px] leading-6 text-muted-foreground">{line.literal}</p>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </section>

          {episode.key_vocabulary.length > 0 && (
            <section aria-labelledby="episode-words">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="episode-words" className="text-subtitle font-semibold">
                  أهم المفردات
                </h2>
                <Button variant="outline" onClick={() => void addAllVocab()} disabled={allAdded || addVocab.isPending}>
                  <Plus className="h-4 w-4" aria-hidden />
                  أضفها كلها إلى كلماتي
                </Button>
              </div>
              <ul className="mt-3 border-t border-border">
                {episode.key_vocabulary.map((v) => {
                  const added = addedVocab.has(v.arabic);
                  return (
                    <li key={v.arabic} className="flex min-h-[68px] items-center gap-3 border-b border-border py-2">
                      <div data-no-translate className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold leading-7">{v.arabic}</p>
                        {v.note && <p className="text-[13px] leading-5 text-muted-foreground">{v.note}</p>}
                      </div>
                      <p dir="ltr" lang="en" data-no-translate className="font-english text-lg font-semibold">
                        {v.english}
                      </p>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => void addOneVocab(v)}
                        disabled={added}
                        aria-label={added ? `${v.english} في كلماتك` : `أضف ${v.english} إلى كلماتي`}
                      >
                        {added ? <Check className="h-5 w-5 text-success-ink" /> : <Plus className="h-5 w-5" />}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {isOwner && (
            <Button variant="ghost" className="-ms-3 text-destructive" onClick={() => setConfirmDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" aria-hidden />
              احذف الحلقة
            </Button>
          )}
        </div>
      </div>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>هل تريد حذف الحلقة؟</AlertDialogTitle>
            <AlertDialogDescription>
              هذا يحذف الحلقة نهائياً. لا يمكن التراجع عن ذلك.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              احذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
};

export default ListenEpisode;
