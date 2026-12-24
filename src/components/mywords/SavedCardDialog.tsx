import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ImagePlus, Loader2, MessageCircleQuestion, Pencil, Play, Trash2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { DUPLICATE_PHRASE_MESSAGE, useUpdateUserPhrase, type UserPhrase } from "@/hooks/useUserPhrases";
import {
  DUPLICATE_WORD_MESSAGE, useAddUserVocabulary, useUpdateUserVocabulary, type UserVocabularyWord,
} from "@/hooks/useUserVocabulary";
import { englishSpeechUrl } from "@/lib/englishSpeech";
import { hasLatinLetters, hasState, momentPath, nextReviewLabel, parseTags } from "@/lib/savedWords";
import { arCount } from "@/lib/strings";
import { familyKey, formatFamily } from "@/lib/wordFamily";
import { cn } from "@/lib/utils";

/** What the dialog is open on: a saved card, or a word being typed in by hand. */
export type SavedCard =
  | { kind: "new" }
  | { kind: "word"; row: UserVocabularyWord }
  | { kind: "phrase"; row: UserPhrase };

interface SavedCardDialogProps {
  card: SavedCard | null;
  onClose: () => void;
  onDelete: (card: Exclude<SavedCard, { kind: "new" }>) => void;
  onPicture: (word: UserVocabularyWord) => void;
  onFamily: (key: string) => void;
  /** Where a word was saved, by name. */
  sourceName: (source: string) => string;
}

/**
 * One saved card, whole: what it means, how it sounds, where it came from and
 * when it comes back, with everything that can be done to it.
 *
 * The list stays a list because all of this lives here. It opens reading; the
 * pencil turns the same dialog into a form.
 */
export function SavedCardDialog({ card, onClose, ...rest }: SavedCardDialogProps) {
  const [editing, setEditing] = useState(false);
  // The last card stays drawn while the dialog closes over it.
  const [shown, setShown] = useState<SavedCard | null>(card);
  useEffect(() => {
    if (card) setShown(card);
    setEditing(false);
  }, [card]);

  const current = card ?? shown;
  return (
    <Dialog open={!!card} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto p-5 sm:p-6 rtl:[&>button.absolute]:left-4 rtl:[&>button.absolute]:right-auto">
        {current &&
          (current.kind === "new" || editing ? (
            <CardForm card={current} onDone={current.kind === "new" ? onClose : () => setEditing(false)} />
          ) : (
            <CardView card={current} onClose={onClose} onEdit={() => setEditing(true)} {...rest} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

function CardView({
  card, onClose, onEdit, onDelete, onPicture, onFamily, sourceName,
}: Omit<SavedCardDialogProps, "card"> & { card: Exclude<SavedCard, { kind: "new" }>; onEdit: () => void }) {
  const { openChat } = useAiAssistant();
  const word = card.kind === "word" ? card.row : null;
  const english = card.kind === "word" ? card.row.word_english : card.row.phrase_english;
  const arabic = card.kind === "word" ? card.row.word_arabic : card.row.phrase_arabic;
  const reading = card.kind === "word" ? card.row.phonetic : card.row.phonetic_ar;
  const videoId = card.row.moment_video_id ?? word?.source_video_id;
  const family = word?.word_family ? familyKey(word.word_family) : null;
  const hard = hasState({ ...card.row, word_english: english }, "hard");

  return (
    <div className="space-y-4">
      <DialogHeader className="space-y-0 pe-10 text-start sm:text-start">
        <div className="flex items-center gap-2">
          {/* Lines saved from a chat can arrive with one side missing. */}
          <DialogTitle className="min-w-0 break-words text-[28px] font-semibold leading-10">
            <bdi dir="ltr" className="font-english" data-no-translate={!!english || undefined}>{english || "بلا نص إنجليزي"}</bdi>
          </DialogTitle>
          {english && (
            <SayButton
              text={english}
              url={card.kind === "word" ? card.row.word_audio_url : card.row.phrase_audio_url}
              label="استمع إلى النطق"
            />
          )}
        </div>
        <DialogDescription data-no-translate className="font-arabic text-lg leading-8 text-foreground"><bdi>{arabic}</bdi></DialogDescription>
        {reading && <p data-no-translate className="text-sm leading-6 text-muted-foreground"><bdi>{reading}</bdi></p>}
      </DialogHeader>

      {word?.image_url && (
        <img src={word.image_url} alt="" loading="lazy" className="max-h-52 w-full rounded-2xl bg-muted object-contain" />
      )}

      {(word?.sentence_english || word?.sentence_text) && (
        <div className="flex items-start gap-2 rounded-2xl bg-muted p-3.5">
          <div className="min-w-0 flex-1">
            {word.sentence_english && (
              <p className="leading-7"><bdi dir="ltr" className="font-english">{word.sentence_english}</bdi></p>
            )}
            {word.sentence_text && (
              <p data-no-translate className="font-arabic text-sm leading-6 text-muted-foreground"><bdi>{word.sentence_text}</bdi></p>
            )}
          </div>
          {word.sentence_english && <SayButton text={word.sentence_english} label="استمع إلى الجملة" />}
        </div>
      )}
      {card.kind === "phrase" && card.row.notes && (
        <p data-no-translate className="rounded-2xl bg-muted p-3.5 font-arabic text-sm leading-6"><bdi>{card.row.notes}</bdi></p>
      )}
      {word?.mnemonic && <p data-no-translate className="text-sm leading-6 text-muted-foreground"><bdi>{word.mnemonic}</bdi></p>}

      {videoId && (
        <Link
          to={momentPath(videoId, card.row.moment_start_ms)}
          className="flex min-h-12 items-center gap-3 rounded-2xl border border-border px-3.5 py-2 text-foreground no-underline transition-colors hover:bg-muted"
        >
          <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold leading-6">شاهد اللحظة</span>
            {card.row.moment_title && (
              <span className="block truncate text-[13px] leading-5 text-muted-foreground">
                <bdi data-no-translate>{card.row.moment_title}</bdi>
              </span>
            )}
          </span>
        </Link>
      )}

      <dl className="divide-y divide-border border-y border-border text-sm">
        <Fact label="الجدول">{nextReviewLabel(card.row)}</Fact>
        <Fact label="المراجعات">
          {card.row.repetitions === 0
            ? "لم تراجعها بعد"
            : arCount(card.row.repetitions, { one: "مرة واحدة", two: "مرتان", few: "مرات", many: "مرة" })}
          {hard && <span className="font-semibold text-clay-ink"> · صعبة عليك</span>}
        </Fact>
        {word && (
          <Fact label="المصدر">
            <bdi>{(word.source === "anki_import" && word.deck_name) || sourceName(word.source)}</bdi>
          </Fact>
        )}
        {word?.word_family && (
          <Fact label="عائلة الكلمة">
            {family ? (
              <button
                type="button"
                onClick={() => onFamily(family)}
                className="-my-2 min-h-11 font-english font-semibold underline underline-offset-4"
              >
                {formatFamily(word.word_family)}
              </button>
            ) : (
              <bdi>{word.word_family}</bdi>
            )}
          </Fact>
        )}
        {word?.tags && word.tags.length > 0 && (
          <Fact label="الوسوم"><bdi data-no-translate>{word.tags.map((tag) => `#${tag}`).join(" ")}</bdi></Fact>
        )}
      </dl>

      <div className={cn("grid gap-2", word ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
        <Action
          icon={<MessageCircleQuestion aria-hidden />}
          label="اسأل"
          onClick={() => {
            onClose();
            openChat({ arabic: word?.sentence_text || arabic, english: word?.sentence_english || english });
          }}
        />
        <Action icon={<Pencil aria-hidden />} label="عدّل" onClick={onEdit} />
        {word && (
          <Action
            icon={<ImagePlus aria-hidden />}
            label={word.image_url ? "صورة أخرى" : "صورة"}
            onClick={() => onPicture(word)}
          />
        )}
        <Action icon={<Trash2 aria-hidden />} label="احذف" danger onClick={() => onDelete(card)} />
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-end">{children}</dd>
    </div>
  );
}

function Action({ icon, label, onClick, danger }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <Button variant="outline" className={cn("h-12 px-3", danger && "border-destructive/60 text-clay-ink")} onClick={onClick}>
      {icon}
      {label}
    </Button>
  );
}

/** Plays the recording on file, or makes one on the tap that asks for it. */
function SayButton({ text, url, label }: { text: string; url?: string | null; label: string }) {
  const { isPlaying, play, stop } = useAudioPlayer();
  const [loading, setLoading] = useState(false);

  const say = async () => {
    if (isPlaying) return stop();
    if (url) return play(url);
    setLoading(true);
    try {
      play(await englishSpeechUrl(text));
    } catch {
      toast.error("تعذّر تشغيل الصوت. حاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button variant="ghost" size="icon" className="shrink-0" aria-label={label} title={label} disabled={loading} onClick={() => void say()}>
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : <Volume2 aria-hidden />}
    </Button>
  );
}

const orNull = (text: string) => text.trim() || null;

function CardForm({ card, onDone }: { card: SavedCard; onDone: () => void }) {
  const addWord = useAddUserVocabulary();
  const updateWord = useUpdateUserVocabulary();
  const updatePhrase = useUpdateUserPhrase();
  const word = card.kind === "word" ? card.row : null;
  const phrase = card.kind === "phrase" ? card.row : null;

  const [english, setEnglish] = useState(word?.word_english ?? phrase?.phrase_english ?? "");
  const [arabic, setArabic] = useState(word?.word_arabic ?? phrase?.phrase_arabic ?? "");
  const [sentence, setSentence] = useState(word?.sentence_english ?? "");
  const [sentenceArabic, setSentenceArabic] = useState(word?.sentence_text ?? "");
  const [tags, setTags] = useState((word?.tags ?? []).join("، "));
  const [notes, setNotes] = useState(phrase?.notes ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const saving = addWord.isPending || updateWord.isPending || updatePhrase.isPending;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!hasLatinLetters(english)) return setProblem("اكتب النص الإنجليزي بحروف إنجليزية.");
    if (!arabic.trim()) return setProblem("اكتب المعنى بالعربية.");
    setProblem(null);
    try {
      if (word) {
        const list = parseTags(tags);
        await updateWord.mutateAsync({
          word,
          edit: {
            word_english: english.trim(),
            word_arabic: arabic.trim(),
            sentence_english: orNull(sentence),
            sentence_text: orNull(sentenceArabic),
            tags: list.length > 0 ? list : null,
          },
        });
      } else if (phrase) {
        await updatePhrase.mutateAsync({
          phrase,
          edit: { phrase_english: english.trim(), phrase_arabic: arabic.trim(), notes: orNull(notes) },
        });
      } else {
        await addWord.mutateAsync({
          word_english: english.trim(),
          word_arabic: arabic.trim(),
          sentence_english: orNull(sentence) ?? undefined,
          source: "manual",
        });
      }
      toast.success(card.kind === "new" ? "أُضيفت الكلمة" : "حُفظ التعديل");
      onDone();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setProblem(
        message === DUPLICATE_WORD_MESSAGE || message === DUPLICATE_PHRASE_MESSAGE
          ? message
          : "تعذّر الحفظ. حاول مرة أخرى.",
      );
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <DialogHeader className="pe-10 text-start sm:text-start">
        <DialogTitle className="font-semibold">
          {card.kind === "new" ? "أضف كلمة" : phrase ? "عدّل العبارة" : "عدّل البطاقة"}
        </DialogTitle>
        <DialogDescription>
          {card.kind === "new" ? "تدخل في كلماتك، وتظهر لك في المراجعة." : "يبقى سجل مراجعتها كما هو."}
        </DialogDescription>
      </DialogHeader>

      <Field id="card-english" label={phrase ? "العبارة بالإنجليزية" : "الكلمة بالإنجليزية"}>
        <Input id="card-english" dir="ltr" lang="en" autoComplete="off" maxLength={300} value={english} onChange={(e) => setEnglish(e.target.value)} className="font-english" />
      </Field>
      <Field id="card-arabic" label="المعنى بالعربية">
        <Input id="card-arabic" dir="rtl" lang="ar" autoComplete="off" maxLength={300} value={arabic} onChange={(e) => setArabic(e.target.value)} />
      </Field>
      {!phrase && (
        <Field id="card-sentence" label="جملة بالإنجليزية (اختياري)">
          <Textarea id="card-sentence" dir="ltr" lang="en" rows={2} maxLength={500} value={sentence} onChange={(e) => setSentence(e.target.value)} className="font-english" />
        </Field>
      )}
      {word && (
        <>
          <Field id="card-sentence-arabic" label="معنى الجملة (اختياري)">
            <Textarea id="card-sentence-arabic" dir="rtl" lang="ar" rows={2} maxLength={500} value={sentenceArabic} onChange={(e) => setSentenceArabic(e.target.value)} />
          </Field>
          <Field id="card-tags" label="الوسوم، وبينها فاصلة">
            <Input id="card-tags" dir="auto" autoComplete="off" maxLength={300} value={tags} onChange={(e) => setTags(e.target.value)} />
          </Field>
        </>
      )}
      {phrase && (
        <Field id="card-notes" label="ملاحظة (اختياري)">
          <Textarea id="card-notes" dir="auto" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      )}

      {problem && <p role="alert" className="text-sm font-medium text-clay-ink">{problem}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={saving}>
          {saving ? "جارٍ الحفظ…" : card.kind === "new" ? "أضف الكلمة" : "حفظ"}
        </Button>
        <Button type="button" variant="outline" onClick={onDone} disabled={saving}>إلغاء</Button>
      </div>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
