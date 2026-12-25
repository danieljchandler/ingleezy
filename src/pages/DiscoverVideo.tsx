import { safeEmbedUrl, safeExternalHttpsUrl } from "@/lib/safeEmbedUrl";
import { useState, useEffect, useRef, useCallback, useMemo, type ReactNode } from "react";
import { useAiAssistant, usePageAiContext } from "@/contexts/AiAssistantContext";
import { useParams, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useDiscoverVideo, type DiscoverVideo as DiscoverVideoType } from "@/hooks/useDiscoverVideos";
import { useAuth } from "@/hooks/useAuth";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { useAddUserPhrase } from "@/hooks/useUserPhrases";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { IconBack } from "@/components/shared/DirectionalIcon";
import { Loader2, BookOpen, Check, ChevronDown, Pause, Play, Heart, Share2, SlidersHorizontal } from "lucide-react";
import { useVideoLikeCount, useIsVideoLiked, useLikeVideo, useUnlikeVideo } from "@/hooks/useVideoLikes";
import { useRecordVideoView } from "@/hooks/useDiscoverFeed";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { extractTikTokVideoId, getTikTokEmbedUrl } from "@/lib/videoEmbed";
import {
  resolveDiscoverVideoAudioUrl,
  extractAndUploadAudioClip,
  synthesizeAndUploadTTS,
  extractAudioClipFromUrl,
} from "@/lib/vocabularyAudioContext";
import type { TranscriptLine, WordToken, VocabItem } from "@/types/transcript";
import { VideoRating } from "@/components/discover/VideoRating";
import { AskAISentence } from "@/components/shared/AskAISentence";
import { TranslationPair } from "@/components/shared/TranslationPair";
import { FushaLine } from "@/components/shared/FushaLine";
import { useFushaLines } from "@/hooks/useFushaLines";
import { useDisplayPrefs } from "@/hooks/useDisplayPrefs";
import { LineShadowPanel } from "@/components/pronunciation/LineShadowPanel";
import type { ExternalYouTubeController } from "@/components/pronunciation/ClipSourcePlayer";
import { DIALECT_LOCALE, extractYouTubeId, type ShadowClip } from "@/hooks/useShadowQueue";
import { loadYouTubeIframeAPI } from "@/lib/youtubeIframeApi";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { WatchToolbar } from "@/components/watch/WatchToolbar";
import {
  dialectName,
  formatClock,
  hasArabic,
  lineStopStep,
  lineView,
  nextSpeed,
  supportLabel,
  videoLevel,
} from "@/lib/watch";
import { supabase } from "@/integrations/supabase/client";
import { useRecordWordLookup, type WordLookup } from "@/hooks/useVideoDebrief";
import { VideoDebriefCard } from "@/components/discover/VideoDebriefCard";
import { OnScreenTextPanel } from "@/components/discover/OnScreenTextPanel";
import { SlowListenControl } from "@/components/discover/SlowListenControl";
import { ChunkCapture } from "@/components/discover/ChunkCapture";
import { LoadError } from "@/components/discover/LoadError";
import { SaveLineButton } from "@/components/discover/SaveLineButton";
import { isAlreadySaved, lineIndexAtMs, momentFields, parseStartParam } from "@/lib/clipMoment";
import { isMissingRowError } from "@/lib/queryErrors";
import { createDriftGuard, frameTimeSeconds } from "@/lib/tiktokFrameSync";
import { screenTextFor, splitTranscriptLines } from "@/lib/onScreenText";
import { recordContinue } from "@/lib/continueProgress";
import { useUserLevel } from "@/hooks/useUserLevel";
import { useQueryClient } from "@tanstack/react-query";
import { shareLink } from "@/lib/shareLink";
import { Sparkles } from "lucide-react";

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
    tiktokEmbedLoad?: () => void;
  }
}

/* ── Clickable Word Token ─────────────────────────────────── */
const ClickableWord = ({
  token,
  parentLine,
  onSave,
  isSaved,
}: {
  token: WordToken;
  parentLine: TranscriptLine;
  onSave?: (word: VocabItem) => void;
  isSaved?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [liveTranslation, setLiveTranslation] = useState<string | null>(null);
  const [liveMsa, setLiveMsa] = useState<string | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);

  // A real gloss exists if gloss is set and is not a legacy compound marker
  const hasGloss = !!token.gloss && !token.gloss.startsWith("(→") && !token.compoundRef;
  const displayGloss = hasGloss ? token.gloss : liveTranslation;

  const vocabItem: VocabItem = {
    arabic: token.surface,
    english: displayGloss || token.gloss || "",
    sentenceText: parentLine.arabic,
    sentenceEnglish: parentLine.translation,
    startMs: parentLine.startMs,
    endMs: parentLine.endMs,
  };

  // Auto-translate when popover opens and no gloss exists
  useEffect(() => {
    if (open && !hasGloss && !liveTranslation && !isTranslating) {
      setIsTranslating(true);
      supabase.functions
        .invoke("translate-phrase", {
          body: {
            phrase: token.surface,
            sentenceArabic: parentLine.arabic,
            sentenceEnglish: parentLine.translation,
          },
        })
        .then(({ data, error }) => {
          if (!error && data?.translation) {
            setLiveTranslation(data.translation);
            if (data.msa) setLiveMsa(data.msa);
          }
        })
        .catch((err) => console.warn("Word translation failed:", err))
        .finally(() => setIsTranslating(false));
    }
  }, [open, hasGloss, liveTranslation, isTranslating, token.surface]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <span
          className={cn(
            "cursor-pointer transition-colors duration-150 rounded px-0.5",
            "hover:bg-primary/15 hover:text-primary",
          )}
          role="button"
          tabIndex={0}
        >
          {token.surface}
        </span>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        className="w-auto min-w-[200px] p-3 z-[100]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-3">
          <div className="text-center border-b border-border pb-2">
            <p
              className="text-xl font-bold text-foreground mb-1"
              dir="rtl"
            >
              {token.surface}
            </p>
            {displayGloss && <p className="text-sm text-muted-foreground">{displayGloss}</p>}
            {(token.standard || liveMsa) && (
              <p className="text-xs text-muted-foreground/70" dir="rtl">
                (فصحى: {token.standard || liveMsa})
              </p>
            )}
            {!displayGloss && isTranslating && (
              <div className="flex items-center justify-center gap-2 mt-1">
                <div className="h-3 w-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                <span className="text-xs text-muted-foreground">جارٍ الترجمة…</span>
              </div>
            )}
            {!displayGloss && !isTranslating && (
              <p className="text-xs text-muted-foreground">لا يتوفر تعريف</p>
            )}
          </div>
          {onSave && displayGloss && (
            <Button
              variant="default"
              size="sm"
              className="w-full justify-start gap-2"
              onClick={() => {
                onSave(vocabItem);
                setOpen(false);
              }}
              disabled={isSaved}
            >
              {isSaved ? (
                <><Check className="h-4 w-4" /> محفوظة في كلماتي</>
              ) : (
                <><BookOpen className="h-4 w-4" /> احفظ في كلماتي</>
              )}
            </Button>
          )}
          <div className="pt-1 border-t border-border">
            <AskAISentence
              arabic={parentLine.arabic}
              english={parentLine.translation}
              variant="chip"
              className="w-full justify-center"
            />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};

/* ── Transcript Line Row ──────────────────────────────────── */
const buildShadowClipForLine = (
  line: TranscriptLine,
  video?: DiscoverVideoType,
  shadowAudioUrl?: string | null,
): ShadowClip | null => {
  const startMs = Number(line.startMs);
  const endMs = Number(line.endMs);
  const hasTiming = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
  const isYouTube = video?.platform === "youtube";
  const youtubeId = isYouTube ? extractYouTubeId(video?.embed_url ?? null, video?.source_url ?? null) : null;

  // Shadowing repeats what was heard, so the text and the locale it is scored
  // against follow the clip: English on an English video, not its scaffold.
  const view = lineView(line);
  if (!video || !view.spoken || !hasTiming) return null;

  const base = {
    id: `line-${line.id}`,
    text: view.spoken,
    translation: view.support,
    startSec: startMs / 1000,
    endSec: endMs / 1000,
    dialect: video.dialect,
    locale: view.spokenLang === "en" ? "en-US" : (DIALECT_LOCALE[video.dialect] ?? "ar-SA"),
    sourceTitle: video.title,
  };

  // Prefer a downloadable native-audio clip whenever we have one. An <audio>
  // element started by the user's tap plays reliably on every platform — the
  // cross-origin YouTube iframe, by contrast, refuses to autoplay until the
  // user has interacted inside it (that's why shadowing used to need the main
  // video played first). We only fall back to driving the iframe when no audio
  // file exists. Either way the reference stays the actual native clip.
  if (shadowAudioUrl) {
    return { ...base, source: "audio", audioUrl: shadowAudioUrl };
  }
  if (isYouTube && youtubeId) {
    return { ...base, source: "youtube", youtubeId };
  }
  return null;
};

/**
 * One line of the transcript.
 *
 * The line as spoken is the big text: English on this app's own uploads, the
 * Arabic speech on bridged Hakiya videos (see `lineView`). Its words are the
 * tap targets — a tap explains the word — so a tap anywhere else on the row,
 * or on its timestamp, plays the line.
 */
const TranscriptRow = ({
  line,
  isCurrent,
  showSupport,
  showLiteral,
  fusha,
  onSaveArabicWord,
  onSaveEnglishWord,
  onLookupEnglishWord,
  savedWords,
  lineRef,
  onPlay,
  children,
}: {
  line: TranscriptLine;
  /** The line the toolbar acts on: highlighted, and the one that shows its tools. */
  isCurrent: boolean;
  showSupport: boolean;
  showLiteral?: boolean;
  /** The line in Modern Standard Arabic, when the Fusha row is on and one exists. */
  fusha?: string;
  onSaveArabicWord?: (word: VocabItem) => void;
  onSaveEnglishWord?: (word: VocabItem) => void;
  /** Told when an English word's meaning was looked up: the debrief quizzes on these. */
  onLookupEnglishWord?: (word: WordLookup) => void;
  savedWords?: Set<string>;
  lineRef?: React.Ref<HTMLLIElement>;
  onPlay: () => void;
  /** Extra controls for the current line (Ask AI, the imitation panel). */
  children?: ReactNode;
}) => {
  const view = lineView(line);
  const isEnglish = view.spokenLang === "en";
  const hasTiming = typeof line.startMs === "number";

  return (
    <li
      ref={lineRef}
      aria-current={isCurrent ? "true" : undefined}
      onClick={(e) => {
        // Words, chips and the imitation panel are controls of their own.
        if ((e.target as HTMLElement).closest("button, [role='button'], a, input, [role='dialog']")) return;
        onPlay();
      }}
      className={cn(
        "flex cursor-pointer flex-col gap-1 rounded-[20px] px-3.5 py-3 transition-colors",
        // Room for the picture held above the lines on a phone and the bar below
        // them, so a line scrolled to is one that can be read.
        "scroll-mb-24 scroll-mt-[46dvh] lg:scroll-mb-4 lg:scroll-mt-4",
        // The line being spoken lifts off the page as a white card, as the
        // design has it; the rest sit flat on the ground.
        isCurrent ? "bg-card shadow-card" : "hover:bg-muted/60",
      )}
    >
      <div className="flex items-start gap-2">
        {hasTiming && (
          <button
            type="button"
            onClick={onPlay}
            aria-label={`شغّل من ${formatClock(line.startMs!)}`}
            className="relative touch-target mt-0.5 shrink-0 rounded-full px-1.5 py-0.5 font-english text-xs tabular-nums leading-5 text-muted-foreground hover:bg-muted"
          >
            {formatClock(line.startMs!)}
          </button>
        )}
        {isEnglish ? (
          <p
            lang="en"
            className={cn(
              "min-w-0 flex-1 font-english",
              isCurrent ? "text-lg font-semibold leading-7 text-foreground" : "text-base leading-6 text-foreground/85",
            )}
          >
            <TappableEnglishText
              text={view.spoken}
              sentenceArabic={view.support}
              source="discover"
              savedWords={savedWords}
              onSaveWord={
                onSaveEnglishWord
                  ? (word) => onSaveEnglishWord({ ...word, startMs: line.startMs, endMs: line.endMs })
                  : undefined
              }
              onLookup={onLookupEnglishWord ? (word) => onLookupEnglishWord({ ...word, lineId: line.id }) : undefined}
            />
          </p>
        ) : (
          <p
            dir="rtl"
            lang="ar"
            data-no-translate
            className={cn(
              "min-w-0 flex-1",
              isCurrent ? "text-lg font-medium leading-8 text-foreground" : "text-base leading-8 text-foreground/85",
            )}
          >
            {line.tokens && line.tokens.length > 0
              ? line.tokens.map((token, i) => (
                  <span key={token.id} className="inline">
                    <ClickableWord
                      token={token}
                      parentLine={line}
                      onSave={onSaveArabicWord}
                      isSaved={savedWords?.has(token.surface)}
                    />
                    {i < line.tokens.length - 1 && !/^[،؟.!:؛]+$/.test(token.surface) && " "}
                  </span>
                ))
              : view.spoken}
          </p>
        )}
      </div>

      {/* Fusha row — the dialect sentence in MSA. Next to the line rather than
          down with the translation, because it is not what the line means. */}
      {fusha && <FushaLine dialect={line.arabic} fusha={fusha} />}

      {showSupport && view.support && (
        isEnglish ? (
          <>
            <p dir="rtl" lang="ar" data-no-translate className="text-sm leading-6 text-muted-foreground">
              {view.support}
            </p>
            {showLiteral && line.literal && (
              <p dir="rtl" lang="ar" className="text-xs leading-5 text-muted-foreground/80">
                <span className="me-1.5 text-[11px] font-semibold">حرفي</span>
                <span data-no-translate>{line.literal}</span>
              </p>
            )}
          </>
        ) : (
          <TranslationPair
            variant="compact"
            literal={showLiteral ? line.literal : undefined}
            natural={view.support}
          />
        )
      )}

      {children}
    </li>
  );
};

/* ── Inline shadow loader: extracts the native clip WAV (when audio is
 *    available) then renders the shadowing panel. ─────────────────────── */
const InlineLineShadow = ({
  clip,
  audioUrl,
  startMs,
  endMs,
  externalYouTubeController,
  onClose,
}: {
  clip: ShadowClip;
  audioUrl: string | null;
  startMs?: number;
  endMs?: number;
  externalYouTubeController?: ExternalYouTubeController | null;
  onClose: () => void;
}) => {
  const [nativeClipWav, setNativeClipWav] = useState<Blob | null>(null);

  useEffect(() => {
    let cancelled = false;
    setNativeClipWav(null);
    if (audioUrl && startMs !== undefined && endMs !== undefined) {
      extractAudioClipFromUrl(audioUrl, startMs, endMs)
        .then((blob) => {
          if (!cancelled) setNativeClipWav(blob);
        })
        .catch(() => {
          /* acoustic component is optional */
        });
    }
    return () => {
      cancelled = true;
    };
  }, [audioUrl, startMs, endMs]);

  return (
    <LineShadowPanel
      clip={clip}
      nativeClipWav={nativeClipWav}
      externalYouTubeController={externalYouTubeController}
      onClose={onClose}
    />
  );
};

/* ── Like Button ──────────────────────────────────────────── */
const LikeButton = ({ videoId, isAuthenticated }: { videoId: string; isAuthenticated: boolean }) => {
  const isLiked = useIsVideoLiked(videoId);
  const { data: likeCount = 0 } = useVideoLikeCount(videoId);
  const likeVideo = useLikeVideo();
  const unlikeVideo = useUnlikeVideo();

  const handleToggle = async () => {
    if (!isAuthenticated) {
      toast.error("سجّل الدخول للإعجاب بالفيديوهات");
      return;
    }
    try {
      if (isLiked) {
        await unlikeVideo.mutateAsync(videoId);
      } else {
        await likeVideo.mutateAsync(videoId);
      }
    } catch {
      toast.error("تعذّر تحديث الإعجاب");
    }
  };

  const isPending = likeVideo.isPending || unlikeVideo.isPending;

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={isPending}
      aria-pressed={isLiked}
      aria-label="أعجبني"
      className={cn(
        "flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 transition-colors",
        isLiked ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted",
      )}
    >
      <Heart className={cn("h-[22px] w-[22px]", isLiked && "fill-primary")} aria-hidden />
      {likeCount > 0 && (
        <span className="font-english text-sm font-semibold tabular-nums">{likeCount}</span>
      )}
    </button>
  );
};

const ShareButton = ({ videoId, title }: { videoId: string; title: string }) => {
  const share = async () => {
    // The clip's own address, without whatever this visit added to it.
    const result = await shareLink({ title, url: `${window.location.origin}/discover/${videoId}` });
    if (result === "copied") toast.success("نُسخ رابط المقطع");
    if (result === "failed") toast.error("تعذّر نسخ الرابط");
  };
  return (
    <button
      type="button"
      onClick={() => void share()}
      aria-label="شارك المقطع"
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground transition-colors hover:bg-muted"
    >
      <Share2 className="h-[22px] w-[22px]" aria-hidden />
    </button>
  );
};

/* ── Grammar Notes Section ───────────────────────────────── */
type GrammarPoint = {
  title: string;
  explanation: string;
  examples?: string[];
  cefr_level?: "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
};

const LEVEL_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
const difficultyToCefr = (d?: string | null): "A1" | "A2" | "B1" | "B2" | "C1" | "C2" => {
  const v = (d || "").toLowerCase();
  if (v.startsWith("begin")) return "A2";
  if (v.startsWith("adv")) return "C1";
  return "B1";
};

const GrammarNotesSection = ({
  videoId,
  points,
  videoDifficulty,
}: {
  videoId: string;
  points: GrammarPoint[];
  videoDifficulty?: string | null;
}) => {
  const { placementLevel } = useUserLevel();
  const qc = useQueryClient();
  const userLevel = (placementLevel as any) || difficultyToCefr(videoDifficulty);
  const [showAll, setShowAll] = useState(false);
  const [generating, setGenerating] = useState(false);

  const filtered = useMemo(() => {
    if (showAll) return points;
    const userIdx = LEVEL_ORDER.indexOf(userLevel);
    if (userIdx < 0) return points;
    return points.filter((p) => {
      const lvl = (p.cefr_level || difficultyToCefr(videoDifficulty)) as any;
      const idx = LEVEL_ORDER.indexOf(lvl);
      // show points at user level or one below
      return idx >= 0 && idx <= userIdx && idx >= userIdx - 1;
    });
  }, [points, showAll, userLevel, videoDifficulty]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("extract-grammar-points", {
        body: { video_id: videoId, target_level: userLevel, count: 4 },
      });
      if (error) throw error;
      if ((data as any)?.added > 0) {
        toast.success(`أُضيفت ${(data as any).added} ملاحظة قواعد جديدة`);
        qc.invalidateQueries({ queryKey: ["discover-video", videoId] });
      } else {
        toast.info((data as any)?.message || "لا ملاحظات قواعد جديدة");
      }
    } catch (e: any) {
      toast.error(e?.message || "تعذّر توليد ملاحظات القواعد");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <details className="group" open>
      <summary className="flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold text-foreground">
        <span className="flex items-center gap-2">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 text-muted-foreground" />
          ملاحظات القواعد ({filtered.length}
          {points.length !== filtered.length ? `/${points.length}` : ""})
        </span>
        <span className="flex items-center gap-2">
          {points.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setShowAll((v) => !v);
              }}
              className="text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
            >
              {showAll ? `مستواي (${userLevel})` : "كل المستويات"}
            </button>
          )}
        </span>
      </summary>
      <div className="mt-3 space-y-2">
        {filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {points.length === 0
              ? "لا ملاحظات قواعد بعد."
              : `لا ملاحظات على مستواك (${userLevel}). جرّب «كل المستويات» أو ولّد المزيد.`}
          </p>
        )}
        {filtered.map((p, i) => (
          <div key={i} className="p-3 rounded-lg bg-muted/50 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-foreground">{p.title}</h4>
              {p.cefr_level && (
                <Badge variant="outline" className="text-[10px] font-mono">{p.cefr_level}</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">{p.explanation}</p>
            {p.examples && p.examples.length > 0 && (
              <ul className="mt-1 space-y-1">
                {p.examples.slice(0, 2).map((ex, j) => (
                  <li
                    key={j}
                    // The examples are quoted transcript lines — English on an
                    // English video. Titles and explanations stay Arabic.
                    className="font-english text-sm text-foreground/90 px-2 py-1 rounded bg-background/60"
                  >
                    {ex}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={handleGenerate}
          disabled={generating}
          className="w-full mt-2"
        >
          {generating ? (
            <Loader2 className="h-3.5 w-3.5 me-2 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 me-2" />
          )}
          ولّد المزيد على مستواي ({userLevel})
        </Button>
      </div>
    </details>
  );
};

/* ── Main Page ────────────────────────────────────────────── */
const VideoPage = () => {
  const { videoId } = useParams<{ videoId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  // Back to wherever the learner came from (the feed, Today, the library); a
  // deep link with no history goes to the library, which owns every video.
  const goBack = useCallback(() => {
    if (location.key !== "default") navigate(-1);
    else navigate("/library");
  }, [location.key, navigate]);
  const [searchParams] = useSearchParams();
  // `?t=<seconds>`: a saved card's link to the moment it came from.
  const [openAtMs] = useState(() => parseStartParam(searchParams.get("t")));
  const { isOpen: askOpen } = useAiAssistant();
  const { data: video, isLoading, error: loadError, isFetching, refetch } = useDiscoverVideo(videoId);
  const { user, isAuthenticated } = useAuth();
  const addUserVocabulary = useAddUserVocabulary();
  const addUserPhrase = useAddUserPhrase();
  const recordLookup = useRecordWordLookup(video?.id);
  const recordView = useRecordVideoView();

  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());
  const [savedLines, setSavedLines] = useState<Set<string>>(new Set());
  const [savingLineId, setSavingLineId] = useState<string | null>(null);
  // On by default: the support line is how a learner new to a clip follows it.
  const [showTranslations, setShowTranslations] = useState(true);
  const [showLiteral, setShowLiteral] = useState(false);
  // Unlike its neighbours, the Fusha switch is the global "Formal Arabic (MSA)"
  // preference rather than page state: a learner who asked for MSA in Settings
  // or on a transcript means it everywhere, and one row appearing on some
  // screens and not others reads as a bug rather than a setting.
  const { prefs: displayPrefs, update: updateDisplayPrefs } = useDisplayPrefs();
  const showFusha = displayPrefs.showFormal;
  const setShowFusha = (on: boolean) => updateDisplayPrefs({ showFormal: on });
  const [playbackMode, setPlaybackMode] = useState<"continuous" | "line">("continuous");
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const [manualLineIndex, setManualLineIndex] = useState(0);
  // Timer-based sync for non-YouTube
  const [timerPlaying, setTimerPlaying] = useState(false);
  const [timerMs, setTimerMs] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playerRef = useRef<any>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const iframeRef = useRef<HTMLDivElement>(null);
  const [resolvedTikTokVideoId, setResolvedTikTokVideoId] = useState<string | null>(null);
  const [resolvedTikTokAuthorUrl, setResolvedTikTokAuthorUrl] = useState<string | null>(null);
  const [isYouTubePlaying, setIsYouTubePlaying] = useState(false);
  const [lineControlIndex, setLineControlIndex] = useState(0);
  const [tiktokAudioUrl, setTiktokAudioUrl] = useState<string | null>(null);
  const [tiktokAudioReady, setTiktokAudioReady] = useState(false);
  // Shadowing: which line's inline panel is open, and the resolved native
  // audio URL used to extract clips for acoustic scoring (null for videos
  // without downloadable audio, e.g. most YouTube).
  const [shadowLineId, setShadowLineId] = useState<string | null>(null);
  const [shadowAudioUrl, setShadowAudioUrl] = useState<string | null>(null);
  const [isTiktokAudioPlaying, setIsTiktokAudioPlaying] = useState(false);
  // When the muted player/v1 iframe never confirms it started (unresolved
  // video id, or cross-origin muted-autoplay refused), we prompt the user to
  // tap the video's own play button. Non-blocking hint — see render below.
  const [tiktokNeedsManualPlay, setTiktokNeedsManualPlay] = useState(false);
  const tiktokAudioRef = useRef<HTMLAudioElement | null>(null);
  // Whether the learner has the hidden audio playing, which outlives an error.
  const wantsAudioRef = useRef(false);
  const phraseEndMsRef = useRef<number | null>(null);
  const phraseStartMsRef = useRef<number | null>(null);
  // Set when "pause after each line" stopped the clip at a line's end, so that
  // playing on moves to the next line instead of stopping again.
  const stoppedAtEndRef = useRef(false);
  const isSeekingRef = useRef(false);
  const shadowPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lineRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const transcriptContainerRef = useRef<HTMLOListElement>(null);

  // Record "continue where you left off" entry, throttled internally to 5s
  useEffect(() => {
    if (!video?.id) return;
    const title = (video as any).title || (video as any).title_arabic || "Video";
    const dialect = (video as any).dialect as string | undefined;
    const totalSec = Math.floor(currentTimeMs / 1000);
    if (totalSec <= 0) {
      recordContinue({ kind: "video", route: `/discover/${video.id}`, title, dialect });
      return;
    }
    const mm = Math.floor(totalSec / 60);
    const ss = (totalSec % 60).toString().padStart(2, "0");
    recordContinue({
      kind: "video",
      // The card says where the learner stopped, so it opens there.
      route: `/discover/${video.id}?t=${totalSec}`,
      title,
      subtitle: `at ${mm}:${ss}`,
      dialect,
    });
  }, [video?.id, currentTimeMs]);

  // Resolve a downloadable native-audio URL for shadowing (used to extract
  // per-line clips for acoustic scoring). Null when none exists yet.
  useEffect(() => {
    if (!video) {
      setShadowAudioUrl(null);
      return;
    }
    let cancelled = false;
    resolveDiscoverVideoAudioUrl(video)
      .then((url) => {
        if (!cancelled) setShadowAudioUrl(url);
      })
      .catch(() => {
        if (!cancelled) setShadowAudioUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [video]);

  const handleToggleShadow = useCallback((lineId: string) => {
    setShadowLineId((cur) => (cur === lineId ? null : lineId));
  }, []);

  // Initialize YouTube player
  useEffect(() => {
    if (!video || video.platform !== "youtube" || !iframeRef.current) return;
    const ytVideoId = video.embed_url.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1];
    if (!ytVideoId) return;

    let cancelled = false;

    const initPlayer = () => {
      if (cancelled || playerRef.current || !iframeRef.current) return;
      playerRef.current = new window.YT.Player(iframeRef.current, {
        videoId: ytVideoId,
        playerVars: {
          enablejsapi: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          ...(openAtMs ? { start: Math.floor(openAtMs / 1000) } : {}),
        },
        events: {
          onStateChange: (event: any) => {
            if (event.data === 1) {
              setIsYouTubePlaying(true);
              // Apply current playback speed when video starts
              playerRef.current?.setPlaybackRate?.(playbackSpeedRef.current);
              if (intervalRef.current) clearInterval(intervalRef.current);
              intervalRef.current = setInterval(() => {
                if (playerRef.current?.getCurrentTime) {
                  setCurrentTimeMs(playerRef.current.getCurrentTime() * 1000);
                }
              }, 200);
            } else if (event.data === 3) {
              // Buffering — do NOT clear isSeekingRef here, as this fires
              // during seeks. The seek is still in progress; let it complete.
            } else {
              // Genuinely stopped (paused=2, ended=0, unstarted=-1, cued=5)
              setIsYouTubePlaying(false);
              isSeekingRef.current = false; // safe to clear now
              if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
              }
            }
          },
        },
      });
    };

    loadYouTubeIframeAPI().then(initPlayer);

    return () => {
      cancelled = true;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
    // The clip's own fields, not the row: a refetched row is a new object, and
    // cleaning up for it stopped the clock under a playing video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id, video?.platform, video?.embed_url, openAtMs]);

  // Apply speed changes to YouTube player
  useEffect(() => {
    if (playerRef.current?.setPlaybackRate) {
      playerRef.current.setPlaybackRate(playbackSpeed);
    }
  }, [playbackSpeed]);

  const stopTikTokAudio = useCallback(() => {
    const audio = tiktokAudioRef.current;
    if (!audio) return;
    audio.pause();
    setIsTiktokAudioPlaying(false);
  }, []);

  const playTikTokAudio = useCallback((startMs?: number) => {
    const audio = tiktokAudioRef.current;
    if (!audio || !tiktokAudioReady) return;
    if (typeof startMs === "number") {
      audio.currentTime = Math.max(0, startMs / 1000);
    }
    audio.play().catch(() => toast.error("تعذّر تشغيل الصوت"));
  }, [tiktokAudioReady]);

  const handleSeek = useCallback((ms: number) => {
    if (playerRef.current?.seekTo) {
      playerRef.current.seekTo(ms / 1000, true);
      playerRef.current.playVideo?.();
      return;
    }
    if (tiktokAudioRef.current && tiktokAudioReady) {
      playTikTokAudio(ms);
    }
  }, [playTikTokAudio, tiktokAudioReady]);

  // Resolve hidden audio source for TikTok videos (from video-audio bucket).
  // Keyed on the clip and its processing state, not on the row object: a
  // refetched row must not swap the source under a playing clip.
  const isTikTokVideo = video?.platform === "tiktok";
  useEffect(() => {
    if (!video || !isTikTokVideo) {
      setTiktokAudioUrl(null);
      setTiktokAudioReady(false);
      return;
    }
    let cancelled = false;
    resolveDiscoverVideoAudioUrl(video).then((url) => {
      if (!cancelled) setTiktokAudioUrl(url);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id, video?.transcription_status, isTikTokVideo]);

  // The signed address lasts an hour. When it runs out under a learner, the
  // audio stops with an error while the muted picture rolls on: ask for a new
  // one and go on from the same second. Once per failure, so a file that is
  // really broken does not ask forever.
  const resumeAudioRef = useRef<{ seconds: number; play: boolean } | null>(null);
  const audioRefreshedAtRef = useRef(0);
  const refreshTikTokAudio = useCallback(() => {
    const audio = tiktokAudioRef.current;
    if (!video || !audio || Date.now() - audioRefreshedAtRef.current < 60_000) return;
    audioRefreshedAtRef.current = Date.now();
    resumeAudioRef.current = { seconds: audio.currentTime, play: wantsAudioRef.current };
    setTiktokAudioReady(false);
    void resolveDiscoverVideoAudioUrl(video).then((url) => {
      if (url) setTiktokAudioUrl(url);
    });
  }, [video]);

  // The hidden TikTok audio always runs at 1x. Its player/v1 iframe takes no
  // rate command, so slowing only the audio dragged the muted picture further
  // out of sync every second; slow listening (SlowListenControl) replays one
  // line on its own element instead.


  // Timer-based playback for non-YouTube videos (respects playback speed)
  useEffect(() => {
    if (timerPlaying) {
      timerRef.current = setInterval(() => {
        setTimerMs((prev) => prev + Math.round(100 * playbackSpeed));
      }, 100);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerPlaying, playbackSpeed]);

  /**
   * Save a tapped word to My Words. `studied` is the language of the word
   * itself: English on this app's own videos, Arabic on bridged ones. It
   * decides what the flashcard's fallback audio reads out and in which voice —
   * an English word read by the dialect voice, or its Arabic scaffold read in
   * place of the English line, would teach the wrong sound.
   */
  const saveWord = useCallback(
    async (word: VocabItem, studied: "en" | "ar") => {
      if (!isAuthenticated || !user) {
        toast.error("سجّل الدخول لحفظ الكلمات");
        return;
      }
      const savedKey = studied === "en" ? word.english.toLowerCase() : word.arabic;
      try {
        // Best-effort: clip the sentence audio from the source video so the
        // flashcard plays with native audio. If native audio isn't available
        // (typical for YouTube videos without an extracted track), fall back
        // to TTS so the flashcard is always saved with playable audio.
        let sentenceAudioUrl: string | undefined;
        let wordAudioUrl: string | undefined;
        if (
          video &&
          typeof word.startMs === "number" &&
          typeof word.endMs === "number" &&
          word.endMs > word.startMs
        ) {
          try {
            const audioSrc = await resolveDiscoverVideoAudioUrl(video);
            if (audioSrc) {
              const uploaded = await extractAndUploadAudioClip(
                audioSrc,
                word.startMs,
                word.endMs,
                user.id,
                "sentence",
              );
              if (uploaded) sentenceAudioUrl = uploaded;
            }
          } catch (clipErr) {
            console.warn("Discover sentence audio clip failed:", clipErr);
          }
        }

        // TTS fallback for sentence + word: the dialect voice for Arabic, the
        // default (English) voice for English.
        const voice = studied === "en" ? null : video?.dialect ?? null;
        const sentence = studied === "en" ? word.sentenceEnglish : word.sentenceText;
        const spokenWord = studied === "en" ? word.english : word.arabic;
        if (!sentenceAudioUrl && sentence) {
          sentenceAudioUrl =
            (await synthesizeAndUploadTTS(sentence, user.id, voice, "sentence")) ?? undefined;
        }
        if (!wordAudioUrl && spokenWord) {
          wordAudioUrl =
            (await synthesizeAndUploadTTS(spokenWord, user.id, voice, "word")) ?? undefined;
        }

        await addUserVocabulary.mutateAsync({
          word_arabic: word.arabic,
          word_english: word.english,
          // sentence_text holds the Arabic, sentence_english the English, on
          // both kinds of video.
          sentence_text: word.sentenceText,
          sentence_english: word.sentenceEnglish,
          sentence_audio_url: sentenceAudioUrl,
          word_audio_url: wordAudioUrl,
          source: "discover",
          // Which video it came from, so the debrief can quiz "the words you
          // saved from this clip".
          source_video_id: video?.id,
          ...momentFields(video, word.startMs, word.endMs),
        });
        setSavedWords((prev) => new Set(prev).add(savedKey));
        toast.success("حُفظت في كلماتي");
      } catch (err) {
        if (isAlreadySaved(err)) {
          setSavedWords((prev) => new Set(prev).add(savedKey));
          toast.info("موجودة في كلماتي");
        } else {
          toast.error("تعذّر حفظ الكلمة");
        }
      }
    },
    [isAuthenticated, user, video, addUserVocabulary],
  );
  const handleSaveToMyWords = useCallback((word: VocabItem) => saveWord(word, "ar"), [saveWord]);
  const handleSaveEnglishWord = useCallback((word: VocabItem) => saveWord(word, "en"), [saveWord]);
  /** Keep a whole line as a phrase, with the moment it was said. */
  const saveLine = async (line: TranscriptLine) => {
    const view = lineView(line);
    const english = view.spokenLang === "en" ? view.spoken : view.support;
    const arabic = view.spokenLang === "en" ? view.support : view.spoken;
    if (!english || !arabic || savedLines.has(line.id)) return;
    setSavingLineId(line.id);
    try {
      await addUserPhrase.mutateAsync({
        phrase_arabic: arabic,
        phrase_english: english,
        source: "discover",
        ...momentFields(video, line.startMs, line.endMs),
      });
      setSavedLines((prev) => new Set(prev).add(line.id));
      toast.success("حُفظ السطر في عباراتك");
    } catch (err) {
      if (isAlreadySaved(err)) {
        setSavedLines((prev) => new Set(prev).add(line.id));
        toast.info("هذا السطر في عباراتك");
      } else {
        toast.error("تعذّر حفظ السطر");
      }
    } finally {
      setSavingLineId(null);
    }
  };
  // Which line has the phrase picker open (chunk capture).
  const [chunkLineId, setChunkLineId] = useState<string | null>(null);
  const translateChunk = useCallback(
    async (phrase: string) => {
      const { data, error } = await supabase.functions.invoke("translate-phrase", {
        body: { phrase, dialect: video?.dialect, mode: "phrase", direction: "en_to_ar" },
      });
      return !error && typeof data?.translation === "string" ? data.translation : null;
    },
    [video?.dialect],
  );

  const allLines = useMemo(
    () => ((video?.transcript_lines as any[]) ?? []) as TranscriptLine[],
    [video],
  );
  // Overlays are shown above the transcript, never played as speech.
  const lines = useMemo(() => splitTranscriptLines(allLines).spoken, [allLines]);
  const screenText = useMemo(() => screenTextFor(video), [video]);

  // Shown under the on-screen text instead of at the foot of the page when
  // there is a caption for it to explain, or the clip is a meme.
  const contextBesideScreenText =
    !!video?.cultural_context?.trim() && (screenText.length > 0 || !!video?.is_meme);

  // Most of the Discover library was analysed before the Fusha pass existed,
  // so the row is filled in on demand the first time a learner asks for it.
  const { fushaFor, status: fushaStatus } = useFushaLines(
    lines,
    showFusha,
    video?.dialect ?? "Gulf",
  );

  // For YouTube: find active line by time. For others: use manual index.
  const isYouTube = video?.platform === "youtube";
  const isTikTok = video?.platform === "tiktok";
  // On a phone the picture stays on screen over the lines, so it leaves them
  // half the height; on a wide screen it has a side to itself.
  const horizontalVideoMaxHeightClass = "max-h-[min(45vh,calc(100dvh-15rem))] lg:max-h-[calc(100dvh-14rem)]";
  const verticalVideoMaxHeightClass = "max-h-[40dvh] lg:max-h-[calc(100dvh-19rem)]";

  const playLineByIndex = useCallback(
    (index: number) => {
      if (!lines.length) return;
      const clampedIndex = Math.max(0, Math.min(index, lines.length - 1));
      const targetLine = lines[clampedIndex];
      if (!targetLine) return;

      setLineControlIndex(clampedIndex);
      setManualLineIndex(clampedIndex);

      // Track the target line's start/end time for phrase-mode pause
      stoppedAtEndRef.current = false;
      phraseStartMsRef.current = targetLine.startMs ?? null;
      phraseEndMsRef.current = targetLine.endMs ?? null;

      if (isYouTube && targetLine.startMs !== undefined) {
        isSeekingRef.current = true;
        setTimeout(() => { isSeekingRef.current = false; }, 2000);
        handleSeek(targetLine.startMs);
      } else if (isTikTok && targetLine.startMs !== undefined) {
        if (tiktokAudioReady && tiktokAudioRef.current) {
          isSeekingRef.current = true;
          setTimeout(() => { isSeekingRef.current = false; }, 1500);
          tiktokAudioRef.current.currentTime = targetLine.startMs / 1000;
          tiktokAudioRef.current.play().catch(() => {});
        } else {
          // Fallback: legacy TikTok without uploaded source audio
          setTimerMs(targetLine.startMs);
        }
      }
    },
    [handleSeek, isYouTube, isTikTok, lines, tiktokAudioReady],
  );

  useEffect(() => {
    return () => {
      if (shadowPollRef.current) clearInterval(shadowPollRef.current);
    };
  }, []);

  // Drives shadow-clip playback through the MAIN video's already-existing YT
  // player instead of a fresh iframe. A brand new hidden iframe created only
  // for shadowing has no prior engagement with the browser's autoplay policy,
  // so its first programmatic playVideo() gets silently blocked until some
  // other YouTube embed on the page has already played — this is why
  // shadowing previously required pressing play on the main video first.
  // Reusing the main player, which is already proven to play, avoids that.
  const mainYouTubeShadowController = useMemo<ExternalYouTubeController | null>(() => {
    if (!isYouTube) return null;
    return {
      play: async (startSec, endSec, rate, onEnded) => {
        const p = playerRef.current;
        if (!p?.seekTo || !p?.playVideo) return false;
        if (shadowPollRef.current) {
          clearInterval(shadowPollRef.current);
          shadowPollRef.current = null;
        }
        isSeekingRef.current = true;
        setTimeout(() => { isSeekingRef.current = false; }, 1200);
        try {
          p.setPlaybackRate?.(rate);
        } catch {
          /* not all rates supported */
        }
        p.seekTo(startSec, true);
        p.playVideo();

        // Confirm playback actually STARTED (currentTime advancing inside the
        // clip, or player state === PLAYING) before reporting success. If it
        // never starts within the watchdog window, resolve false so the panel
        // recovers instead of hanging forever on "Listening…".
        return await new Promise<boolean>((resolve) => {
          const startedAt = Date.now();
          let confirmed = false;
          let lastCur = -1;
          let settled = false;
          const settle = (v: boolean) => { if (!settled) { settled = true; resolve(v); } };
          shadowPollRef.current = setInterval(() => {
            const cur = p.getCurrentTime?.() ?? 0;
            if (!confirmed) {
              const advancing = lastCur >= 0 && cur > lastCur + 0.01;
              const isPlaying = p.getPlayerState?.() === 1; // YT.PlayerState.PLAYING
              if ((isPlaying || advancing) && cur >= startSec - 0.3 && cur < endSec) {
                confirmed = true;
                settle(true);
              } else if (Date.now() - startedAt > 5000) {
                if (shadowPollRef.current) {
                  clearInterval(shadowPollRef.current);
                  shadowPollRef.current = null;
                }
                try { p.pauseVideo?.(); } catch { /* ignore */ }
                settle(false);
                return;
              }
            }
            lastCur = cur;
            if (confirmed && cur >= endSec - 0.05) {
              try { p.pauseVideo?.(); } catch { /* ignore */ }
              if (shadowPollRef.current) {
                clearInterval(shadowPollRef.current);
                shadowPollRef.current = null;
              }
              try {
                p.setPlaybackRate?.(playbackSpeedRef.current);
              } catch {
                /* not all rates supported */
              }
              onEnded();
            }
          }, 100);
        });
      },
      pause: () => {
        if (shadowPollRef.current) {
          clearInterval(shadowPollRef.current);
          shadowPollRef.current = null;
        }
        playerRef.current?.pauseVideo?.();
      },
    };
  }, [isYouTube]);

  const activeLineId = useMemo(() => {
    if (!lines.length) return null;
    if (isYouTube) {
      if (currentTimeMs <= 0) return null;
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (line.startMs !== undefined && currentTimeMs >= line.startMs) {
          if (line.endMs === undefined || currentTimeMs <= line.endMs + 500) {
            return line.id;
          }
        }
      }
      return null;
    }
    if (isTikTok && tiktokAudioReady) {
      if (currentTimeMs <= 0) return null;
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (line.startMs !== undefined && currentTimeMs >= line.startMs) {
          if (line.endMs === undefined || currentTimeMs <= line.endMs + 500) {
            return line.id;
          }
        }
      }
      return null;
    }
    // Timer-based sync fallback (legacy TikTok without uploaded audio)
    if (timerMs > 0 || timerPlaying) {
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (line.startMs !== undefined && timerMs >= line.startMs) {
          if (line.endMs === undefined || timerMs <= line.endMs + 500) {
            return line.id;
          }
        }
      }
      return null;
    }
    // Fallback: manual navigation
    const idx = Math.max(0, Math.min(manualLineIndex, lines.length - 1));
    return lines[idx]?.id ?? null;
  }, [lines, currentTimeMs, isYouTube, isTikTok, tiktokAudioReady, manualLineIndex, timerMs, timerPlaying]);

  const activeLine = useMemo(
    () => lines.find((l) => l.id === activeLineId) ?? null,
    [lines, activeLineId],
  );

  // In phrase mode, show the line at lineControlIndex to avoid stale activeLine during seek lag
  const displayLine = (playbackMode === "line" && lines[lineControlIndex])
    ? lines[lineControlIndex]
    : activeLine ?? lines[lineControlIndex] ?? null;

  usePageAiContext(
    useMemo(
      () =>
        video
          ? {
              kind: "video" as const,
              title: video.title,
              summary: `Watching a ${video.dialect} dialect video${video.cefr_level ? ` (${video.cefr_level})` : ""} with tap-to-translate subtitles.`,
              content: displayLine
                ? (() => {
                    const view = lineView(displayLine);
                    return `Current subtitle: ${view.spoken}${view.support ? ` — ${view.support}` : ""}`;
                  })()
                : undefined,
            }
          : null,
      [video, displayLine],
    ),
  );
  const displayLineShadowClip = useMemo(
    () => (displayLine ? buildShadowClipForLine(displayLine, video ?? undefined, shadowAudioUrl) : null),
    [displayLine, video, shadowAudioUrl],
  );

  useEffect(() => {
    if (!activeLine) return;
    if (isSeekingRef.current) return;
    if (playbackMode === "line") return;
    const nextIndex = lines.findIndex((line) => line.id === activeLine.id);
    if (nextIndex >= 0) {
      setLineControlIndex(nextIndex);
      setManualLineIndex(nextIndex);
    }
  }, [activeLine, lines, playbackMode]);

  // `?t=`: stand on the line it falls in, in view, before anything plays.
  // After the effect above, which would put a clip that has not started on line one.
  const openedAtRef = useRef(false);
  useEffect(() => {
    if (openAtMs === null || openedAtRef.current || lines.length === 0) return;
    openedAtRef.current = true;
    const index = lineIndexAtMs(lines, openAtMs);
    setLineControlIndex(index);
    setManualLineIndex(index);
    phraseStartMsRef.current = lines[index].startMs ?? null;
    phraseEndMsRef.current = lines[index].endMs ?? null;
    if (index > 0) requestAnimationFrame(() => lineRefs.current.get(lines[index].id)?.scrollIntoView({ block: "center" }));
  }, [openAtMs, lines]);

  // Turning "pause after each line" on: aim it at the line playing now. It does
  // not stop the clip here — it stops at that line's end, as its name says.
  useEffect(() => {
    if (playbackMode !== "line") return;
    stoppedAtEndRef.current = false;
    const currentLine = lines[lineControlIndex];
    if (currentLine) {
      phraseStartMsRef.current = currentLine.startMs ?? null;
      phraseEndMsRef.current = currentLine.endMs ?? null;
    }
  }, [playbackMode]); // intentionally exclude lines/lineControlIndex — only fire on mode switch

  // "Pause after each line" for both YouTube and TikTok (hidden audio). The
  // decision is `lineStopStep`; this applies it.
  useEffect(() => {
    if (playbackMode !== "line") return;
    const isPlaying = isYouTube ? isYouTubePlaying : (isTikTok && isTiktokAudioPlaying);
    if (!isPlaying) return;

    const startMs = phraseStartMsRef.current;
    const endMs = phraseEndMsRef.current;

    if (isSeekingRef.current) {
      if (startMs != null && endMs != null && currentTimeMs >= startMs && currentTimeMs < endMs) {
        isSeekingRef.current = false;
      }
      return;
    }

    const step = lineStopStep({
      nowMs: currentTimeMs,
      startMs,
      endMs,
      stoppedAtEnd: stoppedAtEndRef.current,
      lines,
    });
    if (step.kind === "pause") {
      stoppedAtEndRef.current = true;
      if (isYouTube) {
        playerRef.current?.pauseVideo?.();
        setIsYouTubePlaying(false);
      } else if (isTikTok) {
        tiktokAudioRef.current?.pause();
      }
    } else if (step.kind === "follow") {
      stoppedAtEndRef.current = false;
      const next = lines[step.index];
      phraseStartMsRef.current = next?.startMs ?? null;
      phraseEndMsRef.current = next?.endMs ?? null;
      if (next) {
        setLineControlIndex(step.index);
        setManualLineIndex(step.index);
      }
    }
  }, [currentTimeMs, isYouTube, isTikTok, isYouTubePlaying, isTiktokAudioPlaying, playbackMode, lines]);

  // Auto-scroll to active line
  useEffect(() => {
    if (!activeLineId) return;
    const el = lineRefs.current.get(activeLineId);
    if (el && transcriptContainerRef.current) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeLineId]);

  // Track view progress for personalized feed (throttled every 10s, marks complete at >=85%)
  const lastReportedRef = useRef<{ s: number; completed: boolean }>({ s: 0, completed: false });
  useEffect(() => {
    if (!videoId || !user) return;
    // Use the real media clock (currentTimeMs) whenever one drives playback:
    // YouTube, native html5, and TikTok with an extracted audio track. Only the
    // legacy manual-timer TikTok fallback relies on timerMs. Reading timerMs on
    // the TikTok-audio path left watched_seconds at 0 and never recorded a view.
    const usingRealClock =
      isYouTube || video?.platform === "html5" || (isTikTok && tiktokAudioReady);
    const seconds = Math.floor((usingRealClock ? currentTimeMs : timerMs) / 1000);
    if (seconds <= 0) return;
    const duration = video?.duration_seconds ?? 0;
    const completed = duration > 0 && seconds / duration >= 0.85;
    const last = lastReportedRef.current;
    if (seconds - last.s < 10 && completed === last.completed) return;
    lastReportedRef.current = { s: seconds, completed };
    recordView.mutate({ videoId, watchedSeconds: seconds, completed });
  }, [currentTimeMs, timerMs, videoId, user, video?.duration_seconds, video?.platform, isYouTube, isTikTok, tiktokAudioReady, recordView]);


  const vocabulary = useMemo(
    () => ((video?.vocabulary as any[]) ?? []) as VocabItem[],
    [video],
  );

  const resolvedEmbedUrl = useMemo(() => {
    if (!video) return "";
    // embed_url is stored data and lands in an iframe src: only allow-listed
    // https embed hosts get through (javascript:/data: URLs render nothing).
    if (video.platform !== "tiktok") return safeEmbedUrl(video.embed_url) ?? "";

    return (
      safeEmbedUrl(
        getTikTokEmbedUrl(video.embed_url) ||
          getTikTokEmbedUrl(video.source_url) ||
          video.embed_url,
      ) ?? ""
    );
  }, [video]);

  const tiktokVideoId = useMemo(() => {
    if (!video || video.platform !== "tiktok") return null;

    const source = `${resolvedEmbedUrl} ${video.embed_url} ${video.source_url}`;
    const match = source.match(/(?:video\/|embed\/v2\/|player\/v1\/)(\d{8,})/);
    return match?.[1] ?? null;
  }, [video, resolvedEmbedUrl]);

  const resolvedTikTokCiteUrl = useMemo(() => {
    if (!video || video.platform !== "tiktok") return "";
    if (resolvedTikTokVideoId && resolvedTikTokAuthorUrl) {
      return (
        safeExternalHttpsUrl(`${resolvedTikTokAuthorUrl.replace(/\/$/, "")}/video/${resolvedTikTokVideoId}`) ??
        ""
      );
    }

    // Prefer a canonical watch URL whenever we have an ID.
    // Short/share/embed URLs are more likely to trigger unavailable responses in embed.js.
    if (resolvedTikTokVideoId) {
      return `https://www.tiktok.com/video/${resolvedTikTokVideoId}`;
    }

    return safeExternalHttpsUrl(video.source_url) || safeExternalHttpsUrl(resolvedEmbedUrl || video.embed_url) || "";
  }, [video, resolvedEmbedUrl, resolvedTikTokAuthorUrl, resolvedTikTokVideoId]);

  // Use TikTok's official player iframe as a muted visual companion only.
  // Audio comes exclusively from the extracted source track below.
  //
  // The mute MUST come from the URL param, spelled `muted` (an earlier `mute=1`
  // was ignored, leaving the player audible). But muting alone isn't enough: a
  // cross-origin iframe won't honour a postMessage("play") until it has had a
  // real user gesture INSIDE it, so the first press of our external red button
  // could never start the frame (tapping the video directly did, because that
  // is an in-iframe gesture).
  //
  // `autoplay=1` is what breaks that deadlock: the player is allowed to start
  // muted on its own (muted autoplay needs no gesture), and once it has started
  // it accepts our play/pause/seek commands for the rest of the session. We
  // immediately park it (seek 0 + pause) on that first autoplay tick — see the
  // priming branch in the message listener — so it sits warmed-up and ready
  // without running ahead of the audio.
  const tiktokIframeUrl = useMemo(() => {
    if (!video || video.platform !== "tiktok") return "";
    // rel=0 disables TikTok's "more videos" related-videos overlay. Without it,
    // once the primed frame is sitting paused the player covers it with a grid
    // of other clips instead of the still poster frame.
    const params = "?autoplay=1&muted=1&music_info=0&description=0&rel=0";
    if (resolvedTikTokVideoId) return `https://www.tiktok.com/player/v1/${resolvedTikTokVideoId}${params}`;
    return resolvedEmbedUrl;
  }, [video, resolvedEmbedUrl, resolvedTikTokVideoId]);

  const tiktokIframeElRef = useRef<HTMLIFrameElement | null>(null);
  const sendTikTokCommand = useCallback((type: string, value?: number) => {
    const iframe = tiktokIframeElRef.current;
    if (!iframe?.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(
        { type, "x-tiktok-player": true, value },
        "*",
      );
    } catch {
      // best-effort visual sync only
    }
  }, []);

  // Robust, self-correcting sync of the muted TikTok video to a desired play
  // state. A single fire-and-forget postMessage("play") races the iframe
  // player's initialization and is silently dropped — which is why pressing
  // the custom (red) play button below the video used to start the audio but
  // leave the video frozen. Here we re-send the command until the player
  // confirms the target state via onStateChange (1 = playing, 2 = paused,
  // 0 = ended), or we exhaust a short retry budget.
  const tiktokPlayerReadyRef = useRef(false);
  // One-time autoplay "priming": the muted frame is allowed to start on its own
  // (muted autoplay needs no gesture); once it has, later play commands land. We
  // park it immediately so it doesn't run ahead of the audio. mountedAt bounds
  // priming to that initial autoplay, so a much later in-iframe tap isn't parked.
  const tiktokPrimedRef = useRef(false);
  const tiktokMountedAtRef = useRef(0);
  // Whether the frame has already been aligned to the audio for the current
  // play run. Guards against re-seeking on every "playing" event — buffering
  // recovery (state 3 → 1) mid-clip otherwise re-seeks and makes motion choppy.
  const tiktokAlignedRef = useRef(false);
  // The frame's own clock against the audio's: when a report of it is a reason
  // to seek (src/lib/tiktokFrameSync.ts has the rule and its history).
  const tiktokDriftGuardRef = useRef(createDriftGuard());
  // The player refused muted autoplay (its error 3002): no command will start
  // it until the learner taps inside the frame.
  const tiktokAutoplayRefusedRef = useRef(false);
  /** Seek the frame to the audio, and leave the guard alone while it settles. */
  const alignTikTokFrame = useCallback(
    (seconds: number) => {
      sendTikTokCommand("seekTo", seconds);
      tiktokDriftGuardRef.current.noteAligned(Date.now());
    },
    [sendTikTokCommand],
  );
  const tiktokObservedStateRef = useRef<number | null>(null);
  const tiktokVideoSyncTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ensureTikTokVideoPlaying = useCallback((desired: boolean) => {
    if (tiktokVideoSyncTimerRef.current) {
      clearInterval(tiktokVideoSyncTimerRef.current);
      tiktokVideoSyncTimerRef.current = null;
    }
    // Only the player/v1 iframe accepts inbound postMessage control. When we
    // never resolved a numeric TikTok video id the iframe falls back to a plain
    // embed URL that ignores these commands, so there's nothing to drive — ask
    // the user to tap the video's own play button instead.
    if (!resolvedTikTokVideoId) {
      if (desired) setTiktokNeedsManualPlay(true);
      return;
    }
    const reachedTarget = () =>
      desired
        ? tiktokObservedStateRef.current === 1
        : tiktokObservedStateRef.current === 2 || tiktokObservedStateRef.current === 0;
    if (reachedTarget()) {
      if (desired) setTiktokNeedsManualPlay(false);
      return;
    }
    if (desired && tiktokAutoplayRefusedRef.current) {
      setTiktokNeedsManualPlay(true);
      return;
    }
    // Align the muted video to the hidden audio (our master clock) before we
    // start it, so the frame and the sound begin from the same position.
    if (desired) {
      const audio = tiktokAudioRef.current;
      if (audio) alignTikTokFrame(audio.currentTime);
    }
    const attempt = () => {
      // Re-assert mute (defense in depth) then drive to the desired state.
      sendTikTokCommand("mute");
      sendTikTokCommand(desired ? "play" : "pause");
    };
    attempt();
    // Retry on a time budget rather than a fixed count: the player can take a
    // second or two to finish initializing, and commands sent before its
    // onPlayerReady are silently dropped. Keep re-asserting until the player
    // confirms the target state via onStateChange, or ~4s elapse.
    const startedAt = Date.now();
    tiktokVideoSyncTimerRef.current = setInterval(() => {
      if (reachedTarget()) {
        if (desired) setTiktokNeedsManualPlay(false);
        if (tiktokVideoSyncTimerRef.current) {
          clearInterval(tiktokVideoSyncTimerRef.current);
          tiktokVideoSyncTimerRef.current = null;
        }
        return;
      }
      if (Date.now() - startedAt > 4000) {
        if (tiktokVideoSyncTimerRef.current) {
          clearInterval(tiktokVideoSyncTimerRef.current);
          tiktokVideoSyncTimerRef.current = null;
        }
        // The frame never reported "playing" — muted cross-origin autoplay is
        // not guaranteed even with autoplay permission. Surface a manual-tap
        // hint so the user can start the video with a real in-iframe gesture.
        if (desired && tiktokObservedStateRef.current !== 1) {
          setTiktokNeedsManualPlay(true);
        }
        return;
      }
      attempt();
    }, 300);
  }, [sendTikTokCommand, alignTikTokFrame, resolvedTikTokVideoId]);

  // Stop any pending retry loop when the video changes or the page unmounts,
  // so a stray timer never posts commands to a torn-down iframe.
  useEffect(() => {
    setTiktokNeedsManualPlay(false);
    tiktokPrimedRef.current = false;
    tiktokMountedAtRef.current = Date.now();
    tiktokAlignedRef.current = false;
    tiktokAutoplayRefusedRef.current = false;
    tiktokDriftGuardRef.current.reset();
    return () => {
      if (tiktokVideoSyncTimerRef.current) {
        clearInterval(tiktokVideoSyncTimerRef.current);
        tiktokVideoSyncTimerRef.current = null;
      }
    };
  }, [video?.id]);

  // Listen for TikTok player state changes so pressing play/pause INSIDE the
  // TikTok iframe also drives our hidden audio (and therefore the transcript
  // + translation sync). Without this, tapping play on the TikTok video
  // itself leaves the audio + subtitles frozen.
  useEffect(() => {
    if (!isTikTok || !tiktokIframeUrl) return;
    const onMessage = (e: MessageEvent) => {
      const data = e?.data as { type?: string; value?: any; "x-tiktok-player"?: boolean } | undefined;
      if (!data || data["x-tiktok-player"] !== true) return;
      // Only the TikTok frame we rendered may drive playback state.
      const frameWindow = tiktokIframeElRef.current?.contentWindow;
      if (!frameWindow || e.source !== frameWindow) return;
      // Re-assert mute whenever the player talks to us (defense in depth).
      const audio = tiktokAudioRef.current;
      switch (data.type) {
        case "onPlayerReady":
          tiktokPlayerReadyRef.current = true;
          sendTikTokCommand("mute");
          break;
        case "onStateChange":
        case "onPlay":
        case "play": {
          sendTikTokCommand("mute");
          const state =
            data.type === "onStateChange" && typeof data.value === "number"
              ? data.value
              : null;
          if (state !== null) {
            // Record the player's real state so ensureTikTokVideoPlaying's
            // retry loop can stop once the video actually reaches the target.
            tiktokObservedStateRef.current = state;
            // The frame is actually playing now — clear any manual-tap hint.
            if (state === 1) {
              setTiktokNeedsManualPlay(false);
              tiktokAutoplayRefusedRef.current = false;
            }
          }
          // "Playing" = an explicit state 1, or a bare onPlay/play with no value.
          const startedPlaying = state === 1 || state === null;

          // Priming: the very first "playing" comes from autoplay=1, before the
          // user pressed play. Park the muted video at the start (paused, warmed
          // up) so later play commands are honoured — and do NOT start the audio.
          if (
            startedPlaying &&
            !tiktokPrimedRef.current &&
            Date.now() - tiktokMountedAtRef.current < 6000 &&
            (!audio || audio.paused)
          ) {
            tiktokPrimedRef.current = true;
            sendTikTokCommand("seekTo", 0);
            sendTikTokCommand("pause");
            break;
          }

          if (!audio || !tiktokAudioReady) break;
          // Mirror the player's real state onto the hidden audio (master clock).
          if (state === 2) {
            tiktokAlignedRef.current = false; // real pause — next play re-aligns
            if (!audio.paused) audio.pause();
          } else if (state === 0) {
            tiktokAlignedRef.current = false;
            audio.pause();
          } else if (startedPlaying) {
            if (audio.paused) {
              // Started from inside the iframe (a direct tap): align the frame
              // to the audio and start the audio so the two run together.
              alignTikTokFrame(audio.currentTime);
              audio.play().catch(() => {});
              tiktokAlignedRef.current = true;
            } else if (!tiktokAlignedRef.current) {
              // First "playing" of this run after a red-button start: align the
              // frame to the audio ONCE. Do NOT repeat on buffering recovery
              // (state 3 → 1) — re-seeking mid-clip is what makes motion choppy.
              alignTikTokFrame(audio.currentTime);
              tiktokAlignedRef.current = true;
            }
          }
          break;
        }
        case "onPause":
        case "pause":
          if (audio && !audio.paused) audio.pause();
          break;
        case "onCurrentTime":
        case "currentTime":
          // Not a seek per tick: that made the picture choppy, and fed itself.
          // But a frame that stalled to buffer comes back behind the audio and
          // stayed there for the rest of the clip, so its own clock is watched
          // and it is seeked again only once the two clearly disagree.
          if (!audio || audio.paused || !tiktokAudioReady) break;
          if (tiktokObservedStateRef.current !== 1 || !tiktokAlignedRef.current) break;
          {
            const seconds = frameTimeSeconds(data.value);
            if (seconds !== null && tiktokDriftGuardRef.current.shouldRealign(seconds, audio.currentTime, Date.now())) {
              alignTikTokFrame(audio.currentTime);
            }
          }
          break;
        case "onPlayerError":
          if (Number(data.value?.errorCode) === 3002) {
            tiktokAutoplayRefusedRef.current = true;
            if (audio && !audio.paused) setTiktokNeedsManualPlay(true);
          }
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [isTikTok, tiktokIframeUrl, tiktokAudioReady, sendTikTokCommand, alignTikTokFrame]);

  // Keep the TikTok iframe visual-only. Sound is driven exclusively by our
  // hidden <audio> element via the extracted source track. (The legacy
  // blockquote embed path has been removed — the iframe is the only renderer.)

  useEffect(() => {
    if (!video || video.platform !== "tiktok") return;

    setResolvedTikTokVideoId(tiktokVideoId);
    setResolvedTikTokAuthorUrl(null);
    if (tiktokVideoId) return;

    const candidateUrl = video.source_url || video.embed_url || resolvedEmbedUrl;
    if (!candidateUrl) return;

    let cancelled = false;

    const resolveTikTokVideoId = async () => {
      try {
        const response = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(candidateUrl)}`);
        const data = await response.json();
        const resolvedId = extractTikTokVideoId(`${data?.html ?? ""} ${data?.author_url ?? ""} ${candidateUrl}`);
        if (!cancelled) {
          if (resolvedId) {
            setResolvedTikTokVideoId(resolvedId);
          }
          const safeAuthorUrl = safeExternalHttpsUrl(typeof data?.author_url === "string" ? data.author_url : null);
          if (safeAuthorUrl) {
            try {
              const authorParsed = new URL(safeAuthorUrl);
              const host = authorParsed.hostname.toLowerCase();
              if ((host === "tiktok.com" || host.endsWith(".tiktok.com")) && authorParsed.pathname.startsWith("/@")) {
                setResolvedTikTokAuthorUrl(safeAuthorUrl);
              }
            } catch {
              /* ignore malformed author_url */
            }
          }
        }
      } catch {
        // Keep best-effort fallback with source URL only.
      }
    };

    resolveTikTokVideoId();

    return () => {
      cancelled = true;
    };
  }, [video, resolvedEmbedUrl, tiktokVideoId]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!video && loadError && !isMissingRowError(loadError)) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="flex flex-col items-center">
          <LoadError title="تعذّر تحميل الفيديو" onRetry={() => void refetch()} retrying={isFetching} />
          <Button variant="ghost" onClick={goBack}>رجوع</Button>
        </div>
      </div>
    );
  }

  if (!video) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-muted-foreground">لم نجد الفيديو</p>
        <Button variant="outline" onClick={goBack}>رجوع</Button>
      </div>
    );
  }

  const spokenLang = lines.some((l) => l.english?.trim()) ? "en" : "ar";
  const hasLiteral = lines.some((l) => l.literal?.trim());
  const level = videoLevel(video);
  const durationMs = (video.duration_seconds ?? 0) * 1000;
  const imitating = !!displayLine && shadowLineId === displayLine.id;

  return (
    <div
      className={cn(
        "min-h-[100dvh] bg-background transition-[padding] duration-300 motion-reduce:transition-none",
        // The Ask panel sits beside the page rather than over it, as in AppShell.
        askOpen && "lg:pe-[28rem]",
      )}
    >
    <div
      className={cn(
        "mx-auto w-full max-w-2xl lg:grid lg:max-w-[88rem] lg:items-start lg:gap-10 lg:px-10",
        isTikTok
          ? "lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]"
          : askOpen
            ? "lg:grid-cols-2 lg:gap-6"
            : "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]",
      )}
    >
      {/* The video stays put and the lines move: under it on a phone, beside it
          on a wide screen. An upright clip takes more of a phone, so there the
          title row scrolls away and only the picture stays. */}
      <div className={isTikTok ? "contents lg:sticky lg:top-0 lg:block lg:py-5" : "sticky top-0 z-30 bg-background pb-2 lg:py-5"}>
        <header className="flex min-h-16 items-center gap-2 px-3 py-2 lg:px-0">
          <button
            type="button"
            onClick={goBack}
            aria-label="رجوع"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted lg:-ms-2.5"
          >
            <IconBack className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 text-start text-[17px] font-semibold leading-6 text-foreground lg:text-xl lg:leading-7">
              <bdi className={hasArabic(video.title) ? undefined : "font-english"}>{video.title}</bdi>
            </h1>
            <p className="truncate text-[13px] leading-5 text-muted-foreground">
              {video.title_arabic && (
                <>
                  <bdi data-no-translate>{video.title_arabic}</bdi>
                  {" · "}
                </>
              )}
              <span>{dialectName(video.dialect)}</span>
              {level && (
                <>
                  {" · "}
                  <bdi>{level}</bdi>
                </>
              )}
            </p>
          </div>
          {video.published && <ShareButton videoId={video.id} title={video.title} />}
          <LikeButton videoId={video.id} isAuthenticated={isAuthenticated} />
        </header>

        <div className={cn(isTikTok && "sticky top-0 z-30 bg-background py-2 lg:static lg:py-0")}>
        <div className="relative mx-3 overflow-hidden rounded-[26px] bg-black sm:mx-4 lg:mx-0">
          {video.platform === "youtube" ? (
            <div className={cn("aspect-video mx-auto", horizontalVideoMaxHeightClass)}>
              <div ref={iframeRef} className="w-full h-full" />
            </div>
          ) : video.platform === "tiktok" ? (
            <div className="mx-auto flex w-full justify-center px-2 py-2">
              <div className="w-full max-w-[420px]">
                <div className={cn("relative aspect-[9/16] w-full overflow-hidden rounded-md bg-black", verticalVideoMaxHeightClass)}>
                  {tiktokIframeUrl ? (
                    <iframe
                      ref={tiktokIframeElRef}
                      src={tiktokIframeUrl}
                      className="absolute inset-0 h-full w-full border-0"
                      title={video.title}
                      allowFullScreen
                      scrolling="no"
                      // autoplay permission is REQUIRED for postMessage("play") to work.
                      // Silence is enforced via the mute=1 URL param (respected on init)
                      // and we never send unmute commands.
                      allow="autoplay; fullscreen; picture-in-picture"
                      referrerPolicy="strict-origin-when-cross-origin"
                    />
                  ) : resolvedTikTokCiteUrl ? (
                    <a
                      href={resolvedTikTokCiteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-full w-full items-center justify-center text-sm text-white/80"
                    >
                      شاهد على تيك توك
                    </a>
                  ) : null}
                  {/* Fallback prompt when the muted iframe never confirms it
                      started. pointer-events-none is essential: the hint must
                      never intercept the tap meant for TikTok's own play button
                      sitting underneath it. */}
                  {tiktokNeedsManualPlay && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
                      <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-medium text-white shadow-lg">
                        المس الفيديو لتشغيله
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className={cn("aspect-video mx-auto", horizontalVideoMaxHeightClass)}>
              {resolvedEmbedUrl ? (
                <iframe
                  src={resolvedEmbedUrl}
                  className="w-full h-full"
                  title={video.title}
                  allowFullScreen
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : null}
            </div>
          )}

          {/* TikTok-only: hidden audio sync. When source MP4 is available we drive
              the highlight from a real <audio> element. Otherwise fall back to a manual timer. */}
          {isTikTok && tiktokAudioUrl && (
            <>
              <audio
                ref={tiktokAudioRef}
                src={tiktokAudioUrl}
                preload="auto"
                crossOrigin="anonymous"
                className="hidden"
                onLoadedMetadata={(e) => {
                  const audio = e.currentTarget;
                  const resume = resumeAudioRef.current;
                  resumeAudioRef.current = null;
                  if (resume) audio.currentTime = resume.seconds;
                  else if (openAtMs && audio.currentTime === 0) audio.currentTime = openAtMs / 1000;
                  setTiktokAudioReady(true);
                  sendTikTokCommand("mute");
                  if (resume?.play) audio.play().catch(() => {});
                }}
                onError={refreshTikTokAudio}
                onTimeUpdate={(e) => setCurrentTimeMs((e.currentTarget.currentTime || 0) * 1000)}
                onPlay={() => { wantsAudioRef.current = true; setIsTiktokAudioPlaying(true); ensureTikTokVideoPlaying(true); }}
                onPause={(e) => { if (!e.currentTarget.error) wantsAudioRef.current = false; setIsTiktokAudioPlaying(false); ensureTikTokVideoPlaying(false); }}
                onSeeked={(e) => { sendTikTokCommand("mute"); alignTikTokFrame(e.currentTarget.currentTime); }}
                onEnded={() => { wantsAudioRef.current = false; setIsTiktokAudioPlaying(false); sendTikTokCommand("pause"); }}
              />
              {lines.length > 0 && (
                <div dir="ltr" className="flex items-center gap-3 px-3 pb-2 pt-1 text-white">
                  <button
                    type="button"
                    aria-label={isTiktokAudioPlaying ? "إيقاف مؤقت" : "تشغيل"}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20 transition-colors hover:bg-white/30 disabled:opacity-40"
                    onClick={() => {
                      const audio = tiktokAudioRef.current;
                      if (!audio) return;
                      // Drive the video directly from the click too (rides the real
                      // user gesture, in addition to the audio onPlay/onPause path).
                      if (isTiktokAudioPlaying) {
                        audio.pause();
                        ensureTikTokVideoPlaying(false);
                      } else {
                        audio.play().catch(() => toast.error("تعذّر تشغيل الصوت"));
                        ensureTikTokVideoPlaying(true);
                      }
                    }}
                    disabled={!tiktokAudioReady}
                  >
                    {isTiktokAudioPlaying ? <Pause className="h-[18px] w-[18px] fill-current" /> : <Play className="h-[18px] w-[18px] fill-current" />}
                  </button>
                  <span className="font-english text-xs tabular-nums">{formatClock(currentTimeMs)}</span>
                  {durationMs > 0 && (
                    <>
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/30" aria-hidden>
                        <span
                          className="block h-full rounded-full bg-accent"
                          style={{ width: `${Math.min(100, (currentTimeMs / durationMs) * 100)}%` }}
                        />
                      </span>
                      <span className="font-english text-xs tabular-nums">{formatClock(durationMs)}</span>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {/* Legacy TikTok fallback (no uploaded source audio) */}
          {isTikTok && !tiktokAudioUrl && lines.length > 0 && (
            <div className="flex flex-col items-center gap-1 px-3 pb-2 pt-1 text-white">
              <p className="px-2 text-center text-xs text-white/75">
                صوت هذا المقطع غير متاح لدينا، فالنص لا يتبعه وحده. شغّل الفيديو ثم ابدأ المزامنة.
              </p>
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant={timerPlaying ? "secondary" : "default"}
                  size="sm"
                  className="gap-2"
                  onClick={() => {
                    setTimerPlaying((p) => !p);
                    // Start timer from the current manual line position so the user
                    // can press play without first scrubbing to a line.
                    if (!timerPlaying && timerMs === 0 && lines[manualLineIndex]?.startMs !== undefined) {
                      setTimerMs(lines[manualLineIndex].startMs!);
                    }
                  }}
                >
                  {timerPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {timerPlaying ? "أوقف المزامنة" : "ابدأ مزامنة الترجمة"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-white hover:bg-white/15 hover:text-white"
                  onClick={() => { setTimerPlaying(false); setTimerMs(0); setManualLineIndex(0); setLineControlIndex(0); }}
                >
                  صفّر
                </Button>
                <span className="font-english text-xs tabular-nums">{formatClock(timerMs)}</span>
              </div>
            </div>
          )}
        </div>
        </div>

        <WatchToolbar
          speed={playbackSpeed}
          onSpeed={() => {
            // TikTok's player takes no rate command: slow one line instead.
            if (isTikTok && tiktokAudioUrl) {
              toast.info("في تيك توك استعمل «استمع ببطء» تحت السطر");
              return;
            }
            setPlaybackSpeed((s) => nextSpeed(s));
          }}
          pauseAfterLine={playbackMode === "line"}
          onPauseAfterLine={() => setPlaybackMode((m) => (m === "line" ? "continuous" : "line"))}
          onRepeat={() => playLineByIndex(lineControlIndex)}
          canRepeat={lines.length > 0}
          imitating={imitating}
          onImitate={() => displayLine && handleToggleShadow(displayLine.id)}
          canImitate={!!displayLineShadowClip}
        />
      </div>

      {/* Clearance on a phone for the toolbar, which is fixed to the bottom there. */}
      <main className="min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10 lg:pt-7">
        <section aria-labelledby="watch-transcript" className="px-3 pt-2 lg:px-0">
          <div className="flex items-center justify-between gap-2 px-2">
            <h2 id="watch-transcript" className="font-sans text-[17px] font-semibold leading-6">
              النص
            </h2>
            <div className="flex items-center gap-1">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <Switch checked={showTranslations} onCheckedChange={setShowTranslations} />
                {supportLabel(video.dialect, spokenLang)}
              </label>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="خيارات النص"
                    className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                  >
                    <SlidersHorizontal className="h-5 w-5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 space-y-1 p-2">
                  {hasLiteral && (
                    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-2 text-sm">
                      <span>
                        <span className="block font-medium">حرفي</span>
                        <span className="block text-xs text-muted-foreground">كلمة بكلمة، بترتيب الجملة</span>
                      </span>
                      <Switch checked={showLiteral} onCheckedChange={setShowLiteral} />
                    </label>
                  )}
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-2 text-sm">
                    <span>
                      <span className="block font-medium">فصحى</span>
                      <span className="block text-xs text-muted-foreground">الجملة نفسها بالعربية الفصحى</span>
                    </span>
                    <Switch checked={showFusha} onCheckedChange={setShowFusha} aria-label="أظهر سطر الفصحى" />
                  </label>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {showFusha && fushaStatus === "loading" && (
            <p className="px-2 text-xs text-muted-foreground">جارٍ التحويل إلى الفصحى…</p>
          )}

          <OnScreenTextPanel
            lines={screenText}
            showTranslations={showTranslations}
            onSeek={(seconds) => handleSeek(seconds * 1000)}
            className="mx-1 mb-2"
          />

          {/* A meme's explanation belongs with its caption: the learner reads
              the text on screen, then why it's funny, before the dialogue. */}
          {contextBesideScreenText && (
            <section
              aria-label={video.is_meme ? "تحليل الميم" : "السياق الثقافي"}
              className="mx-1 mb-2 rounded-[20px] bg-muted/50 px-3 py-2.5"
            >
              <h3 className="mb-1 text-xs font-semibold text-muted-foreground">
                {video.is_meme ? "تحليل الميم" : "السياق الثقافي"}
              </h3>
              <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {video.cultural_context}
              </p>
            </section>
          )}

          {lines.length === 0 ? (
            screenText.length > 0 ? null : (
              <p className="px-2 py-8 text-center text-sm text-muted-foreground">لا يتوفر نص للفيديو</p>
            )
          ) : (
            <ol ref={transcriptContainerRef} className="flex flex-col gap-1 pb-3">
              {lines.map((line, index) => {
                const isCurrent = displayLine?.id === line.id;
                const view = lineView(line);
                return (
                  <TranscriptRow
                    key={line.id}
                    line={line}
                    isCurrent={isCurrent}
                    showSupport={showTranslations}
                    showLiteral={showLiteral}
                    fusha={showFusha ? fushaFor(line) : undefined}
                    onSaveArabicWord={isAuthenticated ? handleSaveToMyWords : undefined}
                    onSaveEnglishWord={isAuthenticated ? handleSaveEnglishWord : undefined}
                    onLookupEnglishWord={isAuthenticated ? recordLookup : undefined}
                    savedWords={savedWords}
                    lineRef={(el) => {
                      if (el) lineRefs.current.set(line.id, el);
                      else lineRefs.current.delete(line.id);
                    }}
                    onPlay={() => playLineByIndex(index)}
                  >
                    {isCurrent && view.spoken && (
                      <div className="mt-1 flex flex-wrap gap-2">
                        <AskAISentence
                          arabic={line.arabic}
                          english={view.spokenLang === "en" ? view.spoken : line.translation}
                          variant="chip"
                          className="h-9 bg-muted px-3 text-sm text-foreground hover:bg-muted/70 hover:text-foreground coarse:min-h-11"
                        />
                        {isTikTok && tiktokAudioUrl && (
                          <SlowListenControl
                            audioUrl={tiktokAudioUrl}
                            startMs={line.startMs}
                            endMs={line.endMs}
                            onBeforePlay={stopTikTokAudio}
                          />
                        )}
                        {isAuthenticated && view.support && (
                          <SaveLineButton
                            saved={savedLines.has(line.id)}
                            saving={savingLineId === line.id}
                            onSave={() => void saveLine(line)}
                          />
                        )}
                        {isAuthenticated && view.spokenLang === "en" && chunkLineId !== line.id && (
                          <button
                            type="button"
                            onClick={() => setChunkLineId(line.id)}
                            className="flex h-9 items-center rounded-full bg-muted px-3 text-sm text-foreground transition-colors hover:bg-muted/70 coarse:min-h-11"
                          >
                            احفظ عبارة
                          </button>
                        )}
                      </div>
                    )}
                    {isCurrent && isAuthenticated && view.spokenLang === "en" && chunkLineId === line.id && (
                      <ChunkCapture
                        text={view.spoken}
                        sentenceArabic={view.support}
                        translate={translateChunk}
                        onSave={(item) =>
                          handleSaveEnglishWord({ ...item, startMs: line.startMs, endMs: line.endMs })
                        }
                        onClose={() => setChunkLineId(null)}
                      />
                    )}
                    {isCurrent && imitating && displayLineShadowClip && (
                      <div className="mt-2">
                        <InlineLineShadow
                          clip={displayLineShadowClip}
                          audioUrl={shadowAudioUrl ?? null}
                          startMs={line.startMs}
                          endMs={line.endMs}
                          externalYouTubeController={mainYouTubeShadowController}
                          onClose={() => handleToggleShadow(line.id)}
                        />
                      </div>
                    )}
                  </TranscriptRow>
                );
              })}
            </ol>
          )}
        </section>

        {/* The way into the tutor's debrief of this clip. English clips only:
            the session quizzes the English the learner heard, and a bridged
            Arabic clip has none. */}
        {lines.some((line) => lineView(line).spokenLang === "en") && (
          <div className="mx-3 mt-2 lg:mx-0">
            <VideoDebriefCard videoId={video.id} savedCount={savedWords.size} />
          </div>
        )}

        {/* What the clip teaches, under the transcript rather than competing
            with it. Collapsed except the grammar notes, which are levelled to
            the learner. */}
        <section aria-label="عن المقطع" className="mx-3 mt-2 space-y-4 rounded-[28px] bg-card px-4 py-4 lg:mx-0">
          {vocabulary.length > 0 && (
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 text-muted-foreground" />
                كلمات مهمة ({vocabulary.length})
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {vocabulary.map((v, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-muted px-3 py-2.5"
                  >
                    <span dir="auto" className="font-naskh text-base text-foreground">
                      {v.arabic}
                    </span>
                    <span dir="auto" className="truncate font-heading text-sm text-muted-foreground">{v.english}</span>
                  </div>
                ))}
              </div>
            </details>
          )}

          <GrammarNotesSection
            videoId={video.id}
            points={(video.grammar_points as any[]) ?? []}
            videoDifficulty={video.difficulty}
          />

          {video.cultural_context && !contextBesideScreenText && (
            <details className="group" open={!!video.is_meme}>
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 text-muted-foreground" />
                {video.is_meme ? "تحليل الميم" : "السياق الثقافي"}
              </summary>
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                {video.cultural_context}
              </p>
            </details>
          )}

          {/* Video Rating */}
          <VideoRating videoId={video.id} userId={user?.id} />
        </section>
      </main>
    </div>
    </div>
  );
};

/** One player per clip: moving from one clip to another starts afresh, with no state of the last one. */
const DiscoverVideo = () => {
  const { videoId } = useParams<{ videoId: string }>();
  return <VideoPage key={videoId} />;
};

export default DiscoverVideo;
