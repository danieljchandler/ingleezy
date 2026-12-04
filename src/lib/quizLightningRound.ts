import type { QuizFormat } from "@/lib/quizLadder";
import { seededShuffle } from "@/lib/quizDistractors";

export const LIGHTNING_SECONDS = 60;
export const LIGHTNING_MS = LIGHTNING_SECONDS * 1000;
export const LIGHTNING_TOP_STEP = 4;
export const LIGHTNING_MIN_WORDS = 3;
export const LIGHTNING_REVEAL_MS = { right: 500, wrong: 1200 } as const;

export type LightningFormat = "cloze" | "meaning" | "listen";

export interface LightningAnswer {
  correct: boolean;
  step: number;
  format: QuizFormat;
}

export function lightningFormat(answer: LightningAnswer, hasRecording: boolean): LightningFormat | null {
  if (!answer.correct || answer.step < 1 || answer.step > LIGHTNING_TOP_STEP) return null;
  switch (answer.format) {
    case "cloze-hint":
    case "cloze":
      return "cloze";
    case "meaning":
    case "picture-choice":
      return "meaning";
    case "listen":
      return hasRecording ? "listen" : "meaning";
    default:
      return null;
  }
}

export interface LightningWord<T> {
  id: string;
  format: LightningFormat;
  item: T;
}

export function storedRecording(url: string | null | undefined): string | null {
  return url && !url.startsWith("blob:") ? url : null;
}

export function lightningWordFor<T extends { id: string; audioUrl?: string | null }>(
  answer: LightningAnswer,
  item: T,
): LightningWord<T> | null {
  const audioUrl = storedRecording(item.audioUrl);
  const format = lightningFormat(answer, audioUrl !== null);
  return format ? { id: item.id, format, item: { ...item, audioUrl } } : null;
}

export function addLightningWord<T>(words: readonly LightningWord<T>[], word: LightningWord<T>): LightningWord<T>[] {
  return words.some((w) => w.id === word.id) ? [...words] : [...words, word];
}

export function canOfferLightning(words: readonly unknown[]): boolean {
  return words.length >= LIGHTNING_MIN_WORDS;
}

export interface LightningState {
  order: string[];
  index: number;
  answered: number;
  right: number;
  revealing: boolean;
  startedAt: number;
  endedAt: number | null;
}

export function startLightning(
  ids: readonly string[],
  seed: string,
  now: number,
  previous: readonly string[] = [],
): LightningState {
  let order = seededShuffle([...new Set(ids)], `${seed}:lightning`);
  if (order.length > 1 && order.every((id, i) => previous[i] === id)) order = [...order.slice(1), order[0]];
  return {
    order,
    index: 0,
    answered: 0,
    right: 0,
    revealing: false,
    startedAt: now,
    endedAt: order.length === 0 ? now : null,
  };
}

export function lightningRemainingMs(state: LightningState, now: number): number {
  const end = state.endedAt ?? now;
  return Math.max(0, LIGHTNING_MS - (end - state.startedAt));
}

export function expireLightning(state: LightningState, now: number): LightningState {
  if (state.endedAt !== null || now - state.startedAt < LIGHTNING_MS) return state;
  return { ...state, endedAt: state.startedAt + LIGHTNING_MS, revealing: false };
}

export function answerLightning(state: LightningState, correct: boolean, now: number): LightningState {
  const expired = expireLightning(state, now);
  if (expired.endedAt !== null || expired.revealing) return expired;
  const last = expired.index >= expired.order.length - 1;
  return {
    ...expired,
    answered: expired.answered + 1,
    right: expired.right + (correct ? 1 : 0),
    revealing: true,
    endedAt: last ? now : null,
  };
}

export function nextLightning(state: LightningState, now: number): LightningState {
  if (!state.revealing) return expireLightning(state, now);
  if (state.endedAt !== null) return { ...state, revealing: false };
  const expired = expireLightning(state, now);
  if (expired.endedAt !== null) return expired;
  return { ...expired, index: expired.index + 1, revealing: false };
}

export function currentLightningId(state: LightningState): string | null {
  if (state.endedAt !== null && !state.revealing) return null;
  return state.order[state.index] ?? null;
}

export function lightningOver(state: LightningState): boolean {
  return state.endedAt !== null && !state.revealing;
}

export interface LightningResult {
  right: number;
  answered: number;
  total: number;
  seconds: number;
  cleared: boolean;
}

export function lightningResult(state: LightningState): LightningResult | null {
  if (!lightningOver(state) || state.endedAt === null) return null;
  const elapsed = Math.min(LIGHTNING_MS, state.endedAt - state.startedAt);
  return {
    right: state.right,
    answered: state.answered,
    total: state.order.length,
    seconds: Math.ceil(elapsed / 1000),
    cleared: state.answered === state.order.length,
  };
}
