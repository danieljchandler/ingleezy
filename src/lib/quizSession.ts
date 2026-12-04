export interface QuizSessionStats {
  answered: number;
  correct: number;
  combo: number;
  bestCombo: number;
  promotions: number;
  demotions: number;
}

export const EMPTY_QUIZ_SESSION: QuizSessionStats = {
  answered: 0,
  correct: 0,
  combo: 0,
  bestCombo: 0,
  promotions: 0,
  demotions: 0,
};

export interface QuizAnswerRecord {
  correct: boolean;
  stepBefore: number;
  stepAfter: number;
}

export function recordQuizAnswer(stats: QuizSessionStats, answer: QuizAnswerRecord): QuizSessionStats {
  const combo = answer.correct ? stats.combo + 1 : 0;
  return {
    answered: stats.answered + 1,
    correct: stats.correct + (answer.correct ? 1 : 0),
    combo,
    bestCombo: Math.max(stats.bestCombo, combo),
    promotions: stats.promotions + (answer.stepAfter > answer.stepBefore ? 1 : 0),
    demotions: stats.demotions + (answer.stepAfter < answer.stepBefore ? 1 : 0),
  };
}

export function quizAccuracy(stats: QuizSessionStats): number | null {
  return stats.answered === 0 ? null : stats.correct / stats.answered;
}

export const COMBO_MILESTONES: ReadonlyArray<{ at: number; xp: number }> = [
  { at: 5, xp: 10 },
  { at: 10, xp: 25 },
  { at: 20, xp: 50 },
];

export function comboBonus(combo: number): number | null {
  return COMBO_MILESTONES.find((m) => m.at === combo)?.xp ?? null;
}

export function nextComboMilestone(combo: number): number | null {
  return COMBO_MILESTONES.find((m) => m.at > combo)?.at ?? null;
}

export type BankedBonuses = readonly number[];

export function payComboBonus(combo: number, banked: BankedBonuses): { bonus: number | null; banked: BankedBonuses } {
  const bonus = comboBonus(combo);
  if (bonus === null) return { bonus: null, banked };
  if (banked.includes(combo)) return { bonus: null, banked: banked.filter((m) => m !== combo) };
  return { bonus, banked };
}

export function bankAfterUndo(before: BankedBonuses, paidAt: number | null): BankedBonuses {
  return paidAt === null || before.includes(paidAt) ? before : [...before, paidAt];
}

export interface QuizAnswerTaken<W> {
  stats: QuizSessionStats;
  lightning: W[];
  banked: BankedBonuses;
  paidComboAt: number | null;
}
