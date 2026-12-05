/**
 * The post-video debrief, client side: the conversation as the page holds it,
 * and how it is sent back to the tutor.
 *
 * The thread is richer than a chat log. Besides the tutor's and the learner's
 * messages it holds the cards the session puts in front of the learner (the
 * word quiz, one shadowing card per line), and each card, once finished, is
 * something the tutor must hear about. So the thread is kept as typed items,
 * and `toWireMessages` flattens it into the plain user/assistant turns the
 * edge function reads, describing every finished card in the same words
 * (`describeQuizResults`, `describeShadowResult`) the tutor's prompt expects.
 *
 * The daily recap runs the same shape of session over different steps, so
 * everything here that decides what happens next is generic over the step
 * type and shared with `recap.ts`. The page is left with the rendering and
 * the network.
 *
 * Ingleezy's learner speaks Arabic and studies English, so in the shared
 * types `english` is the word or line being learned and `arabic` is its
 * meaning in the learner's dialect.
 */
import {
  describeQuizResults,
  describeShadowResult,
  type DebriefStep,
  type QuizItem,
  type QuizOutcome,
  type ShadowLine,
  type ShadowOutcome,
} from "../../supabase/functions/_shared/videoDebriefCore";
import { extractYouTubeId, type ShadowClip } from "@/hooks/useShadowQueue";
import type { Rating } from "./spacedRepetition";

export {
  DEBRIEF_STEPS,
  STEP_LABELS,
  stripStepMarker,
  type DebriefStep,
  type QuizItem,
  type QuizOutcome,
  type ShadowLine,
  type ShadowOutcome,
} from "../../supabase/functions/_shared/videoDebriefCore";

/** What `video-debrief`'s plan action answers. */
export interface DebriefPlan {
  video: { id: string; title: string; dialect: string; cefrLevel: string | null };
  /** The learner's CEFR band the tutor pitches its English at. */
  level: string;
  steps: DebriefStep[];
  quiz: QuizItem[];
  shadow: ShadowLine[];
  /** How many quiz words the learner marked themselves, by how. */
  marked: { saved: number; lookedUp: number };
  questionCount: number;
  /** True when the video's study guide was written for this request. */
  preparedNow: boolean;
}

/** One entry in a guided session's thread. */
export type SessionItem<S extends string> =
  | {
      kind: "tutor";
      id: string;
      step: S;
      text: string;
      /** Still arriving. */
      streaming: boolean;
    }
  | { kind: "learner"; id: string; step: S; text: string }
  /** The word quiz. `outcomes` is set once every card has been answered. */
  | { kind: "quiz"; id: string; step: S; outcomes?: QuizOutcome[] }
  /** One line to shadow. `outcome` is set once it was said (or skipped). */
  | { kind: "shadow"; id: string; step: S; lineIndex: number; outcome?: ShadowOutcome };

export type DebriefItem = SessionItem<DebriefStep>;

export interface WireMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * The thread as the tutor reads it.
 *
 * An unfinished card says nothing yet (the learner has not done it), and an
 * empty tutor message (a turn that failed before its first token) would be an
 * assistant turn with no content, which some providers refuse outright.
 */
export function toWireMessages<S extends string>(items: SessionItem<S>[]): WireMessage[] {
  const out: WireMessage[] = [];
  for (const item of items) {
    switch (item.kind) {
      case "tutor":
        if (item.text.trim()) out.push({ role: "assistant", content: item.text });
        break;
      case "learner":
        if (item.text.trim()) out.push({ role: "user", content: item.text });
        break;
      case "quiz":
        if (item.outcomes) out.push({ role: "user", content: describeQuizResults(item.outcomes) });
        break;
      case "shadow":
        if (item.outcome) out.push({ role: "user", content: describeShadowResult(item.outcome) });
        break;
    }
  }
  return out;
}

/** The card a step puts in front of the learner after the tutor's message, if any. */
export type PendingCard = { kind: "quiz" } | { kind: "shadow"; lineIndex: number } | null;

/**
 * What follows a tutor message that did not finish its step.
 *
 * Both sessions name their quiz step `words` and their shadowing step
 * `shadow`. The words step opens with one line from the tutor and then the
 * quiz; the shadowing step alternates a card and the tutor's feedback on it
 * until every line has had its turn. A card already on screen and not yet
 * finished means nothing new is due.
 */
export function pendingCard<S extends string>(
  step: S,
  items: SessionItem<S>[],
  plan: { quiz: readonly unknown[]; shadow: readonly unknown[] },
): PendingCard {
  const inStep = items.filter((item) => item.step === step);
  if (step === "words") {
    if (plan.quiz.length === 0) return null;
    return inStep.some((item) => item.kind === "quiz") ? null : { kind: "quiz" };
  }
  if (step === "shadow") {
    const cards = inStep.filter((item): item is Extract<SessionItem<S>, { kind: "shadow" }> => item.kind === "shadow");
    if (cards.some((card) => !card.outcome)) return null;
    return cards.length < plan.shadow.length ? { kind: "shadow", lineIndex: cards.length } : null;
  }
  return null;
}

/** The step after `current`, or null after the last. */
export function nextStep<S extends string>(steps: readonly S[], current: S): S | null {
  const index = steps.indexOf(current);
  return index >= 0 && index < steps.length - 1 ? steps[index + 1] : null;
}

/** Whether a card in the thread is still waiting for the learner. */
export function hasOpenCard<S extends string>(items: SessionItem<S>[]): boolean {
  return items.some((item) => (item.kind === "quiz" && !item.outcomes) || (item.kind === "shadow" && !item.outcome));
}

/**
 * How a quiz answer reschedules a saved word.
 *
 * Choosing the meaning of a word you saved minutes ago is a genuine retrieval,
 * so it is recorded as one: the same two ratings a recognition card gets for
 * "knew it" and "didn't". There is no "easy": the options were on screen.
 */
export function quizRating(correct: boolean): Rating {
  return correct ? "good" : "again";
}

/** Where the debrief for a video lives. */
export function debriefPath(videoId: string): string {
  return `/debrief/${videoId}`;
}

/** The words a finished quiz says to keep working on, saved ones first. */
export function wordsToReview<Q extends QuizItem>(quiz: Q[], outcomes: QuizOutcome[] | undefined): Q[] {
  if (!outcomes) return [];
  const missed = new Set(outcomes.filter((o) => !o.correct).map((o) => o.english));
  return quiz
    .filter((q) => missed.has(q.english))
    .sort((a, b) => Number(Boolean(b.vocabularyId)) - Number(Boolean(a.vocabularyId)));
}

/** The parts of a video a shadowing clip is cut from. */
export interface ClipVideo {
  title: string;
  dialect: string;
  platform: string;
  embed_url: string | null;
  source_url: string | null;
}

/**
 * The shadowing panel's clip for a line the session picked.
 *
 * The line is English and is scored as English: the recogniser follows the
 * locale, and an English take sent to an Arabic recogniser scores near zero.
 * A downloadable audio file is preferred over driving the YouTube player,
 * since an `<audio>` started by a tap plays on every platform. Null when the
 * line cannot be played here at all.
 */
export function shadowClipFor(
  line: Pick<ShadowLine, "lineId" | "english" | "translation" | "startMs" | "endMs">,
  video: ClipVideo | null | undefined,
  audioUrl: string | null,
): ShadowClip | null {
  if (!video || !(line.endMs > line.startMs)) return null;
  const base = {
    id: `debrief-${line.lineId}`,
    text: line.english,
    translation: line.translation,
    startSec: line.startMs / 1000,
    endSec: line.endMs / 1000,
    dialect: video.dialect,
    locale: "en-US",
    sourceTitle: video.title,
  };
  if (audioUrl) return { ...base, source: "audio", audioUrl };
  const youtubeId =
    video.platform === "youtube" ? extractYouTubeId(video.embed_url ?? null, video.source_url ?? null) : null;
  return youtubeId ? { ...base, source: "youtube", youtubeId } : null;
}
