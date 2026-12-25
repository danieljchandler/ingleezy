import type { CurriculumUnit } from "../../src/lib/lessonContent";

export interface CurriculumStageSource {
  stage: number;
  name: string;
  nameAr: string;
  cefr: string;
  description: string;
}
export interface CurriculumSource {
  stages: CurriculumStageSource[];
  units: CurriculumUnit[];
}
export function idFor(key: string): string;
export function wordKey(unitKey: string, english: string): string;
export function loadCurriculum(source?: string): CurriculumSource;
export function buildSeed(source: CurriculumSource): string;
export function newestSeed(dir?: string): { file: string; sql: string } | null;
