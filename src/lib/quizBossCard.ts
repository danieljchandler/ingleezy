import type { QuizDirection, QuizMemory } from "@/lib/quizLadder";

export interface BossCandidate {
  isLeech: boolean;
  lapses: number;
  direction: QuizDirection;
}

export function canBeBoss(candidate: BossCandidate): boolean {
  return candidate.isLeech && candidate.direction === "recognition" && candidate.lapses > 0;
}

export function pickBoss<T>(cards: readonly T[], read: (card: T) => BossCandidate): number {
  let best = -1;
  let bestLapses = 0;
  cards.forEach((card, i) => {
    const candidate = read(card);
    if (!canBeBoss(candidate)) return;
    if (best === -1 || candidate.lapses > bestLapses) {
      best = i;
      bestLapses = candidate.lapses;
    }
  });
  return best;
}

export function withBossFirst<T>(cards: readonly T[], read: (card: T) => BossCandidate): T[] {
  const boss = pickBoss(cards, read);
  if (boss <= 0) return [...cards];
  return [cards[boss], ...cards.slice(0, boss), ...cards.slice(boss + 1)];
}

export function isBossTurn(input: { answered: number; position: number; candidate: BossCandidate }): boolean {
  return input.answered === 0 && input.position === 0 && canBeBoss(input.candidate);
}

export function bossBeaten(graded: { correct: boolean; item: { boss?: unknown } }): boolean {
  return graded.correct && !!graded.item.boss;
}

export const BOSS_MEMORY: QuizMemory = { stability: 0, repetitions: 0 };

export interface BossInfo {
  lapses: number;
  mnemonic?: string | null;
  pictureUrl?: string | null;
}

export interface BossTurnCard {
  isLeech: boolean;
  lapses: number;
  direction: QuizDirection;
  mnemonic?: string | null;
  pictureUrl?: string | null;
}

export function bossFor(input: {
  answered: number;
  position: number;
  relearn: boolean;
  tracking: boolean;
  card: BossTurnCard;
}): BossInfo | null {
  if (input.relearn) return null;
  const candidate: BossCandidate = {
    isLeech: input.tracking && input.card.isLeech,
    lapses: input.card.lapses,
    direction: input.card.direction,
  };
  if (!isBossTurn({ answered: input.answered, position: input.position, candidate })) return null;
  return {
    lapses: input.card.lapses,
    mnemonic: input.card.mnemonic ?? null,
    pictureUrl: input.card.pictureUrl ?? null,
  };
}
