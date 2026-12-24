import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Check, Play, Pause, X, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CandidateData {
  id: string;
  word_text: string;
  word_standard?: string;
  word_english: string;
  sentence_text?: string;
  sentence_english?: string;
  word_start_ms: number;
  word_end_ms: number;
  sentence_start_ms?: number;
  sentence_end_ms?: number;
  confidence: number;
  classification: "CONCRETE" | "ACTION" | "ABSTRACT";
  status: "pending" | "approved" | "rejected";
  image_enabled: boolean;
}

const KIND = { CONCRETE: "شيء", ACTION: "فعل", ABSTRACT: "فكرة" };

interface CandidateCardProps {
  candidate: CandidateData;
  audioUrl: string | null;
  onUpdate: (id: string, updates: Partial<CandidateData>) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}

export function CandidateCard({ candidate, audioUrl, onUpdate, onApprove, onReject }: CandidateCardProps) {
  const [playingWord, setPlayingWord] = useState(false);
  const [playingSentence, setPlayingSentence] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const playClip = useCallback((startMs: number, endMs: number, type: "word" | "sentence") => {
    if (!audioUrl) return;

    // Stop any existing playback
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    const audio = new Audio(audioUrl);
    audioRef.current = audio;
    const startSec = Math.max(0, (startMs - 250) / 1000);
    const endSec = (endMs + 250) / 1000;

    audio.currentTime = startSec;

    const setter = type === "word" ? setPlayingWord : setPlayingSentence;
    setter(true);

    const onTimeUpdate = () => {
      if (audio.currentTime >= endSec) {
        audio.pause();
        setter(false);
        audio.removeEventListener("timeupdate", onTimeUpdate);
      }
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", () => setter(false));
    audio.addEventListener("error", () => setter(false));
    audio.play().catch(() => setter(false));
  }, [audioUrl]);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingWord(false);
    setPlayingSentence(false);
  };

  const isLowConfidence = candidate.confidence < 0.6;
  const isDecided = candidate.status !== "pending";
  const suggestImage = candidate.classification === "CONCRETE" || candidate.classification === "ACTION";

  const clip = (playing: boolean, label: string, onPlay: () => void, canPlay: boolean) => (
    <Button
      variant="secondary"
      size="icon"
      className="shrink-0 rounded-full"
      onClick={() => (playing ? stopPlayback() : onPlay())}
      disabled={!audioUrl || !canPlay}
      aria-label={playing ? "أوقف المقطع" : label}
    >
      {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
    </Button>
  );

  return (
    <div className={cn("space-y-3 border-b border-border py-5", candidate.status === "rejected" && "opacity-60")}>
      {isLowConfidence && candidate.status === "pending" && (
        <p className="flex items-center gap-2 text-[13px] leading-5 text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          لسنا متأكدين منها، راجعها
        </p>
      )}

      <div className="flex items-start gap-3">
        {clip(playingWord, "استمع إلى الكلمة", () => playClip(candidate.word_start_ms, candidate.word_end_ms, "word"), true)}
        <div className="min-w-0 flex-1 space-y-2">
          <Input
            value={candidate.word_english}
            onChange={(e) => onUpdate(candidate.id, { word_english: e.target.value })}
            dir="ltr"
            lang="en"
            aria-label="الكلمة بالإنجليزية"
            className="font-english text-lg font-semibold"
            disabled={isDecided}
          />
          <Input
            value={candidate.word_text}
            onChange={(e) => onUpdate(candidate.id, { word_text: e.target.value })}
            dir="rtl"
            lang="ar"
            aria-label="المعنى بالعربية"
            className="font-arabic"
            disabled={isDecided}
          />
        </div>
      </div>

      {candidate.sentence_text && (
        <div className="flex items-start gap-3">
          {clip(
            playingSentence,
            "استمع إلى الجملة",
            () => {
              if (candidate.sentence_start_ms != null && candidate.sentence_end_ms != null) {
                playClip(candidate.sentence_start_ms, candidate.sentence_end_ms, "sentence");
              }
            },
            candidate.sentence_start_ms != null,
          )}
          <div className="min-w-0 flex-1 space-y-2">
            {candidate.sentence_english && (
              <p dir="ltr" lang="en" data-no-translate className="font-english text-[15px] leading-7">{candidate.sentence_english}</p>
            )}
            <Input
              value={candidate.sentence_text}
              onChange={(e) => onUpdate(candidate.id, { sentence_text: e.target.value })}
              dir="rtl"
              lang="ar"
              aria-label="معنى الجملة"
              className="font-arabic"
              disabled={isDecided}
            />
          </div>
          {!isDecided && (
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              onClick={() => onUpdate(candidate.id, { sentence_text: undefined, sentence_english: undefined, sentence_start_ms: undefined, sentence_end_ms: undefined })}
              aria-label="احذف الجملة"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}

      {!isDecided && (
        <>
          <label className="flex min-h-11 items-center gap-3 text-[15px]">
            <Switch
              checked={candidate.image_enabled}
              onCheckedChange={(checked) => onUpdate(candidate.id, { image_enabled: checked })}
            />
            أضف صورة
            {!suggestImage && candidate.image_enabled && (
              <span className="text-[13px] text-muted-foreground">كلمة مجرّدة، وقد لا تفيد الصورة</span>
            )}
            <span className="ms-auto text-[13px] text-muted-foreground">{KIND[candidate.classification]}</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => onReject(candidate.id)}>ارفض</Button>
            <Button onClick={() => onApprove(candidate.id)}>اقبل</Button>
          </div>
        </>
      )}
      {isDecided && (
        <p className="flex items-center gap-2 text-[13px] leading-5 text-muted-foreground">
          {candidate.status === "approved" ? <Check className="h-4 w-4 text-success" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
          {candidate.status === "approved" ? "مقبولة" : "مرفوضة"}
        </p>
      )}
    </div>
  );
}
