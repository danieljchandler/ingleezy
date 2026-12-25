import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Camera, Check, ImagePlus, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { SpeakEnglish } from "@/components/shared/SpeakEnglish";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { byAreaDescending, containFrame, hitArea, labelPlacement } from "@/lib/cameraBoxes";
import { PHOTO_ERROR_COPY, PhotoError, preparePhoto, type PreparedPhoto } from "@/lib/cameraImage";
import { isAlreadySaved } from "@/lib/clipMoment";
import { callLearnerTool, LearnerToolError } from "@/lib/learnerTools";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";
import type { CameraItem } from "../../supabase/functions/_shared/cameraWordsCore";

/**
 * Photo to words: photograph what is around you, tap a thing in the picture to
 * learn its English name, and keep it.
 *
 * Staff only for now; the server refuses anyone else too. The photo exists as
 * bytes in this component and as an object URL for the picture, and nowhere
 * else: it is shrunk and re-encoded here (`preparePhoto`), sent once, and let
 * go when it is replaced or the page closes. A saved word carries no photo, and
 * the assistant is told the words, never the picture.
 */
const CameraWords = () => {
  const { isAdmin, loading } = useAdminAuth();
  const navigate = useNavigate();
  return (
    <AppShell>
      <PageCorner />
      <PageHeader section="كلمات" title="صورة إلى كلمات" word="Camera" hint={PAGE_HINTS["camera"]} />
      {loading ? (
        <div role="status" className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
          <span className="sr-only">لحظة…</span>
        </div>
      ) : isAdmin ? (
        <PhotoWords />
      ) : (
        <EmptyState
          title="هذه الصفحة غير متاحة بعد"
          body="نجرّبها الآن، وستصلك حين تجهز."
          action={<Button onClick={() => navigate("/library")}>إلى صفحة التعلّم</Button>}
        />
      )}
    </AppShell>
  );
};

type Busy = "preparing" | "naming" | null;
type SaveState = "saving" | "saved" | "duplicate" | "error";

/** A tall photo sits in a square, so the word under it is on the first screen of a phone. */
const stageAspect = (photo: { width: number; height: number }) =>
  Math.min(16 / 9, Math.max(1, photo.width / photo.height));

function PhotoWords() {
  const { activeDialect } = useDialect();
  const addWord = useAddUserVocabulary();
  const [photo, setPhoto] = useState<{ url: string; width: number; height: number } | null>(null);
  const [found, setFound] = useState<{ items: CameraItem[]; dialect: string } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [saves, setSaves] = useState<Record<number, SaveState>>({});
  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<{ text: string; retry: boolean } | null>(null);

  const prepared = useRef<PreparedPhoto | null>(null);
  const url = useRef<string | null>(null);
  /** Moves on with every photo and on leaving, so a late answer for an old photo is dropped. */
  const run = useRef(0);
  const captureInput = useRef<HTMLInputElement>(null);
  const pickInput = useRef<HTMLInputElement>(null);

  const dropPhoto = useCallback(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    prepared.current = null;
  }, []);
  useEffect(
    () => () => {
      run.current += 1;
      dropPhoto();
    },
    [dropPhoto],
  );

  const nameThings = async (sent: PreparedPhoto, mine: number) => {
    const dialect = activeDialect;
    setBusy("naming");
    setProblem(null);
    try {
      const { items } = await callLearnerTool<{ items?: CameraItem[] }>("camera_words", { image: sent.base64, dialect });
      if (mine !== run.current) return;
      const things = Array.isArray(items) ? items : [];
      setFound({ items: things, dialect });
      // The biggest thing is open already: there is always a word on screen.
      setSelected(byAreaDescending(things)[0]?.index ?? null);
    } catch (error) {
      if (mine !== run.current) return;
      const known = error instanceof LearnerToolError;
      setProblem({
        text: known ? error.message : "تعذّر التعرّف على ما في الصورة.",
        retry: !known || error.code !== "daily_limit_reached",
      });
    } finally {
      if (mine === run.current) setBusy(null);
    }
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared so choosing the same photo again still counts as a change.
    event.target.value = "";
    if (!file) return;
    const mine = ++run.current;
    dropPhoto();
    setPhoto(null);
    setFound(null);
    setSelected(null);
    setSaves({});
    setProblem(null);
    setBusy("preparing");
    let ready: PreparedPhoto;
    try {
      ready = await preparePhoto(file);
    } catch (error) {
      if (mine !== run.current) return;
      setBusy(null);
      setProblem({ text: error instanceof PhotoError ? error.message : PHOTO_ERROR_COPY.unreadable, retry: false });
      return;
    }
    if (mine !== run.current) return;
    prepared.current = ready;
    url.current = URL.createObjectURL(ready.blob);
    setPhoto({ url: url.current, width: ready.width, height: ready.height });
    await nameThings(ready, mine);
  };

  const save = async (item: CameraItem, index: number, dialect: string) => {
    const mine = run.current;
    const mark = (state: SaveState) => mine === run.current && setSaves((all) => ({ ...all, [index]: state }));
    mark("saving");
    try {
      await addWord.mutateAsync({ word_english: item.english, word_arabic: item.arabic, source: "camera", dialect });
      mark("saved");
    } catch (error) {
      mark(isAlreadySaved(error) ? "duplicate" : "error");
    }
  };

  const item = found && selected !== null ? found.items[selected] : null;

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Photo to words",
        summary: "The learner photographed something and is learning the English names of the things in it. Only the words are known here, never the picture.",
        content:
          [
            found?.items.length ? `Words found: ${found.items.map((i) => `${i.english} (${i.arabic})`).join("; ")}` : "",
            item ? `Selected: ${item.english}` : "",
          ]
            .filter(Boolean)
            .join("\n") || undefined,
      }),
      [found, item],
    ),
  );

  return (
    <div>
      {photo ? (
        <PhotoStage photo={photo} items={found?.items ?? []} selected={selected} onSelect={setSelected} />
      ) : busy === null ? (
        <p className="border-y border-border py-8 text-center text-[17px] leading-8 text-foreground">
          صوّر مطبخك أو مكتبك أو الشارع، ثم المس أي شيء في الصورة لتعرف اسمه.
        </p>
      ) : null}

      {busy && (
        <p role="status" className="mt-4 flex items-center justify-center gap-2 text-[15px] leading-7 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          <span>{busy === "preparing" ? "نجهّز صورتك…" : "نبحث عن الأسماء…"}</span>
        </p>
      )}

      {problem && (
        <div role="alert" className="mt-4 text-center">
          <p className="text-[15px] leading-7 text-foreground">{problem.text}</p>
          {problem.retry && prepared.current && (
            <Button
              variant="outline"
              className="mt-2"
              onClick={() => prepared.current && void nameThings(prepared.current, ++run.current)}
            >
              حاول مرة أخرى
            </Button>
          )}
        </div>
      )}

      {found && found.items.length === 0 && !busy && (
        <p role="status" className="mt-4 text-center text-[15px] leading-7 text-foreground">
          لم نجد شيئاً نسمّيه في هذه الصورة. اقترب أكثر أو أضِئ المكان.
        </p>
      )}

      {item && found && selected !== null && (
        <section aria-label="الكلمة" className="mt-4 border-b border-border pb-4">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-3xl font-semibold leading-10 text-foreground [overflow-wrap:anywhere]">
                <bdi dir="ltr" lang="en" className="font-english">
                  {item.english}
                </bdi>
              </p>
              <p data-no-translate className="text-lg leading-8 text-muted-foreground">
                {item.arabic}
              </p>
            </div>
            <SpeakEnglish key={item.english} text={item.english} label="استمع" />
          </div>
          <SaveButton state={saves[selected]} onSave={() => void save(item, selected, found.dialect)} />
        </section>
      )}

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Button
          size="lg"
          variant={photo ? "outline" : "default"}
          disabled={busy !== null}
          onClick={() => captureInput.current?.click()}
        >
          <Camera aria-hidden /> {photo ? "صورة جديدة" : "التقط صورة"}
        </Button>
        <Button size="lg" variant="outline" disabled={busy !== null} onClick={() => pickInput.current?.click()}>
          <ImagePlus aria-hidden /> اختر من صورك
        </Button>
        {/* The phone's own camera app takes the picture and hands the file back. */}
        <input ref={captureInput} type="file" accept="image/*" capture="environment" hidden tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e)} />
        <input ref={pickInput} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e)} />
      </div>
      <p className="mt-3 text-center text-[13px] leading-6 text-muted-foreground">
        نصغّر صورتك على جهازك ونرسلها لمعرفة الأسماء فقط، ولا نحتفظ بها.
      </p>
    </div>
  );
}

const SaveButton = ({ state, onSave }: { state: SaveState | undefined; onSave: () => void }) => {
  if (state === "saved" || state === "duplicate") {
    return (
      <p role="status" className="mt-3 flex min-h-12 items-center gap-2 text-[15px] font-semibold leading-7 text-success-ink">
        <Check className="h-5 w-5 shrink-0" aria-hidden />
        <span>{state === "saved" ? "حُفظت في كلماتي" : "موجودة في كلماتي"}</span>
      </p>
    );
  }
  return (
    <div className="mt-3">
      <Button className="w-full" onClick={onSave} disabled={state === "saving"}>
        {state === "saving" && <Loader2 className="animate-spin" aria-hidden />}
        <span>احفظ الكلمة</span>
      </Button>
      {state === "error" && (
        <p role="alert" className="mt-2 text-[15px] leading-7 text-foreground">
          تعذّر حفظ الكلمة
        </p>
      )}
    </div>
  );
};

interface PhotoStageProps {
  photo: { url: string; width: number; height: number };
  items: CameraItem[];
  selected: number | null;
  onSelect: (index: number) => void;
}

/** The photo with a box over each thing. Positions on a picture, so it is laid out left to right in both languages. */
function PhotoStage({ photo, items, selected, onSelect }: PhotoStageProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const aspect = stageAspect(photo);
  const frame = containFrame(aspect, photo.width / photo.height);

  // Measured so that a thing too small to tap still gets a 44 px target.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.getBoundingClientRect().width);
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);
  const stage = width > 0 ? { width, height: width / aspect } : null;

  return (
    <div
      ref={box}
      dir="ltr"
      role="group"
      aria-label="صورتك وما فيها"
      className="relative w-full overflow-hidden rounded-2xl bg-muted"
      style={{ aspectRatio: String(aspect) }}
    >
      <img src={photo.url} alt="صورتك" draggable={false} className="absolute inset-0 h-full w-full object-contain" />
      {/* Largest first: a small thing in front of a big one lands on top and can still be tapped. */}
      {byAreaDescending(items).map(({ item, index }) => {
        const { hit, outline } = hitArea(item.box, frame, stage);
        const placement = labelPlacement(item.box, frame, stage);
        const nearRight = frame.x + (item.box.x + item.box.w / 2) * frame.w > 0.6;
        const on = selected === index;
        return (
          <button
            key={index}
            type="button"
            aria-label={item.english}
            aria-pressed={on}
            onClick={() => onSelect(index)}
            style={hit}
            className="group absolute bg-transparent focus-visible:outline-none"
          >
            <span
              aria-hidden
              style={outline}
              className={cn(
                // White with a dark edge shows on any photo.
                "absolute rounded-lg border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.45),inset_0_0_0_1px_rgb(0_0_0/0.45)]",
                "group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2",
                on && "border-[3px] border-accent",
              )}
            >
              <span
                className={cn(
                  "pointer-events-none absolute truncate rounded-md px-1.5 font-english text-[13px] font-semibold leading-6",
                  on ? "bg-accent text-accent-foreground" : "bg-background text-foreground",
                  placement === "inside" ? "left-1 top-1 max-w-[calc(100%-0.5rem)]" : "max-w-[9rem] whitespace-nowrap",
                  placement !== "inside" && (nearRight ? "right-0" : "left-0"),
                  placement === "above" && "bottom-full mb-0.5",
                  placement === "below" && "top-full mt-0.5",
                )}
              >
                {item.english}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default CameraWords;
