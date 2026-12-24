import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Bookmark, Check, Loader2, RotateCcw, Theater } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSRSStats } from "@/hooks/useSRSStats";
import { useAddUserPhrase } from "@/hooks/useUserPhrases";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import { actionCards, type ActionCard, type AssistantAction, type RoleplayScene } from "@/lib/assistantActions";
import { AR } from "@/lib/strings";

/**
 * The cards under a reply: what the tutor offers to do.
 *
 * Nothing runs until the learner taps. A door navigates inside the app, and
 * saving writes the word with the learner's own session.
 */
export function AssistantActionCards({
  actions,
  onStartScene,
  onNavigate,
}: {
  actions: readonly AssistantAction[];
  /** Starts a role-play in this chat. Without it a scene card is not shown. */
  onStartScene?: (scene: RoleplayScene) => void;
  /** Told when a card opened a page, so the panel can get out of its way. */
  onNavigate?: () => void;
}) {
  const cards = actionCards(actions).filter((card) => card.kind !== "scene" || onStartScene);
  if (cards.length === 0) return null;
  return (
    <ul className="mt-2 space-y-2" aria-label="ما يمكنك فعله الآن">
      {cards.map((card) => (
        <li key={card.key} className="flex items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2">
          {card.kind === "save" ? (
            <SaveCard card={card} />
          ) : card.kind === "scene" ? (
            <>
              <CardText title={card.title} detail={card.detail} />
              <Button type="button" size="sm" className="shrink-0 coarse:min-h-11" onClick={() => onStartScene?.(card.scene)}>
                <Theater />
                ابدأ المشهد
              </Button>
            </>
          ) : (
            <DoorCard card={card} onNavigate={onNavigate} />
          )}
        </li>
      ))}
    </ul>
  );
}

function CardText({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold leading-6">{title}</p>
      {detail && (
        <p dir="auto" className="line-clamp-2 text-start text-xs leading-5 text-muted-foreground">
          {detail}
        </p>
      )}
    </div>
  );
}

function DoorCard({ card, onNavigate }: { card: Extract<ActionCard, { kind: "open" | "review" }>; onNavigate?: () => void }) {
  const navigate = useNavigate();
  const review = card.kind === "review";
  const open = () => {
    navigate(card.to, card.kind === "open" && card.state ? { state: card.state } : undefined);
    onNavigate?.();
  };
  return (
    <>
      {review ? <ReviewText title={card.title} /> : <CardText title={card.title} detail={card.detail} />}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0 coarse:min-h-11"
        aria-label={review ? "ابدأ المراجعة" : `افتح: ${card.title}`}
        onClick={open}
      >
        {review ? <RotateCcw /> : <ArrowRight />}
        {review ? "ابدأ" : "افتح"}
      </Button>
    </>
  );
}

function ReviewText({ title }: { title: string }) {
  const { data } = useSRSStats();
  const due = data?.totalDueNow;
  return <CardText title={title} detail={due === undefined ? undefined : due > 0 ? AR.home.cardsDue(due) : "لا بطاقات مستحقة الآن."} />;
}

function SaveCard({ card }: { card: Extract<ActionCard, { kind: "save" }> }) {
  const addWord = useAddUserVocabulary();
  const addPhrase = useAddUserPhrase();
  const [state, setState] = useState<"idle" | "saved" | "duplicate" | "failed">("idle");
  const { english, arabic } = card;
  const pending = addWord.isPending || addPhrase.isPending;
  const done = state === "saved" || state === "duplicate";

  const save = () => {
    const outcome = {
      onSuccess: () => setState("saved"),
      onError: (err: unknown) =>
        setState(err instanceof Error && err.message.includes("موجودة بالفعل") ? "duplicate" : "failed"),
    };
    // One word goes to the word deck, more than one to the phrase deck.
    if (/\s/.test(english)) {
      addPhrase.mutate({ phrase_english: english, phrase_arabic: arabic, source: "ask-ai" }, outcome);
    } else {
      addWord.mutate({ word_english: english, word_arabic: arabic, source: "ask-ai" }, outcome);
    }
  };

  return (
    <>
      <div className="min-w-0 flex-1">
        <p data-no-translate className="text-start">
          <bdi lang="en" className="font-english text-base font-semibold leading-6">
            {english}
          </bdi>
        </p>
        <p className="text-xs leading-5 text-muted-foreground" role={state === "idle" ? undefined : "status"}>
          {state === "saved" ? (
            "حُفظت، وستظهر في مراجعاتك."
          ) : state === "duplicate" ? (
            "محفوظة عندك من قبل."
          ) : state === "failed" ? (
            "تعذّر الحفظ. حاول مرة أخرى."
          ) : (
            <span data-no-translate>{arabic}</span>
          )}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        className="shrink-0 coarse:min-h-11"
        aria-label={done ? `محفوظة: ${english}` : `احفظ: ${english}`}
        disabled={done || pending}
        onClick={save}
      >
        {pending ? <Loader2 className="animate-spin" /> : done ? <Check /> : <Bookmark />}
        {done ? "محفوظة" : "احفظ"}
      </Button>
    </>
  );
}
