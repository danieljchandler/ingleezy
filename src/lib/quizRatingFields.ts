import type { QuizFormat } from "@/lib/quizLadder";
import { optionalColumns } from "@/lib/reviewOptionalColumns";

export interface QuizAsked {
  format: QuizFormat;
  step: number;
}

const columns = optionalColumns("ingleezy:quiz-rating-fields-missing-until", [
  "last_quiz_format",
  "last_quiz_step",
  "last_quiz_at",
]);

export function quizColumnsAvailable(nowMs: number = Date.now()): boolean {
  return columns.available(nowMs);
}

export function markQuizColumnsMissing(nowMs: number = Date.now()): void {
  columns.markMissing(nowMs);
}

export function quizRatingFields(
  asked: QuizAsked | null | undefined,
  reviewedAt: string,
  nowMs: number = Date.now(),
): Record<string, unknown> {
  if (!quizColumnsAvailable(nowMs)) return {};
  return asked
    ? { last_quiz_format: asked.format, last_quiz_step: asked.step, last_quiz_at: reviewedAt }
    : { last_quiz_format: null, last_quiz_step: null, last_quiz_at: null };
}

export function withoutQuizFields(write: Record<string, unknown>): Record<string, unknown> {
  return columns.strip(write);
}

export function isMissingQuizColumn(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  return columns.isMissing(error);
}

export function resetQuizColumnsForTests(): void {
  columns.resetForTests();
}
