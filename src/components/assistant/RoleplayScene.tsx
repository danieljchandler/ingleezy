import { Lightbulb, Loader2, RotateCcw, Square, Theater, Volume2 } from "lucide-react";
import { AssistantActionCards } from "./AssistantActionCards";
import { WordRow } from "@/components/caption";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { TinyMarkdown } from "@/components/shared/TinyMarkdown";
import { Button } from "@/components/ui/button";
import type { DebriefState, RoleplayScene, ScenePreset } from "@/lib/roleplayScenes";
import type { GoalResult, SceneDebrief, TutorReply } from "../../../supabase/functions/_shared/roleplaySceneCore";

/**
 * The parts of a role-play inside the Ask AI chat: the list of scenes, the
 * band while one runs, a tutor's line, and the assessment that closes it.
 */

export function ScenePicker({ presets, onPick }: { presets: readonly ScenePreset[]; onPick: (scene: RoleplayScene) => void }) {
  return (
    <section aria-label="المشاهد">
      <p className="text-[13px] leading-5 text-muted-foreground">أنا أمثّل دوراً، وأنت تتكلم بالإنجليزية لتصل إلى هدف.</p>
      {presets.map((p) => (
        <WordRow key={p.key} title={p.scene.title} subtitle={p.scene.goal} word={p.word} onClick={() => onPick(p.scene)} />
      ))}
    </section>
  );
}

/** The scene being played. The one red block on the panel while it runs. */
export function SceneHeader({ scene, onEnd, busy }: { scene: RoleplayScene; onEnd: () => void; busy: boolean }) {
  return (
    <div role="region" aria-label={`مشهد: ${scene.title}`} className="flex shrink-0 items-center gap-3 bg-accent px-4 py-2 text-accent-foreground">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-6">{scene.title}</p>
        <p className="line-clamp-2 text-xs leading-5">{`هدفك: ${scene.goal}`}</p>
      </div>
      <button
        type="button"
        onClick={onEnd}
        disabled={busy}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-accent-foreground px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-foreground disabled:opacity-60"
      >
        <Square className="h-3 w-3 fill-current" aria-hidden />
        أنهِ المشهد
      </button>
    </div>
  );
}

/** One line in character: the correction first, if there is one, then the English with a key to hear it. */
export function TutorLine({ line, playing, onPlay }: { line: TutorReply; playing: boolean; onPlay?: () => void }) {
  return (
    <>
      {line.correction && (
        <div className="mb-2 flex gap-2 border-b border-border pb-2 text-[13px] leading-6">
          <Lightbulb className="mt-1 h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <div data-no-translate className="min-w-0 flex-1 [&_p]:my-0">
            <TinyMarkdown source={line.correction} renderEnglishRun={(t) => <span className="font-english font-semibold">{t}</span>} />
          </div>
        </div>
      )}
      {line.body && (
        <div data-no-translate className="flex items-start gap-2">
          <p dir="ltr" lang="en" className="min-w-0 flex-1 text-base leading-7">
            <TappableEnglishText text={line.body} source="ask-ai" />
          </p>
          {onPlay && (
            <Button type="button" variant="ghost" size="icon" className="-my-2 shrink-0" aria-label="اسمع هذه الجملة" aria-pressed={playing} onClick={onPlay}>
              <Volume2 className={playing ? "text-accent-ink" : undefined} />
            </Button>
          )}
        </div>
      )}
    </>
  );
}

const GOAL_LINE: Record<GoalResult, string> = {
  reached: "وصلت إلى هدفك.",
  partly: "اقتربت من هدفك.",
  not_yet: "لم تصل إلى هدفك بعد. أعد المشهد متى شئت.",
};

export function SceneDebriefCard({
  scene,
  state,
  onRetry,
  onReplay,
}: {
  scene: RoleplayScene;
  state: DebriefState;
  onRetry: () => void;
  onReplay?: () => void;
}) {
  return (
    <section data-debrief aria-label={`تقييم المشهد: ${scene.title}`} className="scroll-mt-3 rounded-3xl bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold leading-6">
        <Theater className="h-4 w-4 shrink-0" aria-hidden />
        {`تقييم المشهد: ${scene.title}`}
      </h3>
      {state.kind === "loading" && (
        <p role="status" className="mt-2 flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          أراجع ما قلته…
        </p>
      )}
      {state.kind === "empty" && (
        <p className="mt-2 text-[13px] leading-6 text-muted-foreground">انتهى المشهد قبل أن تتكلم، فلا شيء نقيّمه بعد.</p>
      )}
      {state.kind === "failed" && (
        <div role="status" className="mt-2 text-[13px] leading-6">
          <p>تعذّر تقييم المشهد.</p>
          <Button type="button" variant="outline" size="sm" className="mt-2 coarse:min-h-11" onClick={onRetry}>
            <RotateCcw />
            أعد المحاولة
          </Button>
        </div>
      )}
      {state.kind === "ready" && <DebriefBody debrief={state.debrief} />}
      {onReplay && state.kind !== "loading" && state.kind !== "failed" && (
        <Button type="button" variant="outline" size="sm" className="mt-4 coarse:min-h-11" onClick={onReplay}>
          <RotateCcw />
          أعد المشهد
        </Button>
      )}
    </section>
  );
}

function DebriefBody({ debrief }: { debrief: SceneDebrief }) {
  const { goal, wentWell, corrections, words } = debrief;
  return (
    <div className="mt-2 space-y-4 text-sm">
      <p className={goal === "reached" ? "font-semibold text-success-ink" : "font-semibold"}>{GOAL_LINE[goal]}</p>
      {wentWell.length > 0 && (
        <div>
          <h4 className="text-xs text-muted-foreground">ما أحسنته</h4>
          <ul data-no-translate className="mt-1 space-y-1 leading-6">
            {wentWell.map((text) => (
              <li key={text} dir="auto">
                {text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {corrections.length > 0 && (
        <div>
          <h4 className="text-xs text-muted-foreground">قلها هكذا</h4>
          <ul data-no-translate className="mt-1 divide-y divide-border">
            {corrections.map((c) => (
              <li key={c.said + c.better} className="py-2">
                <p dir="auto" className="text-start text-[13px] leading-6 text-destructive line-through">
                  {c.said}
                </p>
                <p dir="ltr" lang="en" className="text-start font-english text-base font-semibold leading-7">
                  {c.better}
                </p>
                <p dir="auto" className="text-[13px] leading-6 text-muted-foreground">
                  {c.note}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {words.length > 0 && (
        <div>
          <h4 className="text-xs text-muted-foreground">من كلمات المشهد</h4>
          <AssistantActionCards actions={words.map((w) => ({ type: "save_word" as const, ...w }))} />
        </div>
      )}
    </div>
  );
}
