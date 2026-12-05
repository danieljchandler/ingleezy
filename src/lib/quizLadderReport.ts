import { LADDER_THRESHOLDS, QUIZ_STEP_COUNT, rungForMemory, type QuizDirection, type QuizFormat } from "@/lib/quizLadder";

export interface LoggedQuizAnswer {
  user_id: string;
  direction: QuizDirection;
  rating: string | null;
  quiz_format: string | null;
  quiz_step: number | null;
  stability_before: number | null;
  repetitions_before: number | null;
  repetitions_after: number | null;
}

export interface Tally {
  answers: number;
  right: number;
  accuracy: number | null;
}

export interface Band extends Tally {
  from: number;
  to: number | null;
}

export type ThresholdVerdict = "hold" | "raise" | "too-few" | "never-settles" | "unclear";

export interface ThresholdReport {
  name: keyof typeof LADDER_THRESHOLDS;
  direction: QuizDirection;
  step: number;
  current: number;
  answers: number;
  learners: number;
  bands: Band[];
  settlesAt: number | null;
  proposed: number | null;
  verdict: ThresholdVerdict;
}

export interface QuizLadderReport {
  target: number;
  minAnswers: number;
  minLearners: number;
  rows: number;
  learners: number;
  unrecorded: number;
  unknown: number;
  onLadder: number;
  fallback: number;
  offLadder: number;
  byStep: Array<{ step: number } & Tally>;
  byFormat: Array<{ format: string } & Tally>;
  thresholds: ThresholdReport[];
}

export interface ReportOptions {
  target?: number;
  minAnswers?: number;
  minBandAnswers?: number;
  minLearners?: number;
  maxPerLearner?: number;
}

const BOUNDARIES: ReadonlyArray<{ name: keyof typeof LADDER_THRESHOLDS; direction: QuizDirection; step: number }> = [
  { name: "firstLookDays", direction: "recognition", step: 2 },
  { name: "gapDays", direction: "recognition", step: 3 },
  { name: "pictureDays", direction: "recognition", step: 4 },
  { name: "hearDays", direction: "recognition", step: 5 },
  { name: "wordDays", direction: "recognition", step: 6 },
  { name: "sentenceDays", direction: "production", step: 8 },
  { name: "replyDays", direction: "production", step: 9 },
  { name: "storyDays", direction: "production", step: 10 },
];

const RIGHT = new Set(["hard", "good", "easy"]);

const ASKED_FORMATS: ReadonlySet<string> = new Set(
  Object.keys({
    "cloze-hint": true,
    cloze: true,
    meaning: true,
    "picture-choice": true,
    listen: true,
    "word-choice": true,
    "reply-choice": true,
    speak: true,
    "speak-sentence": true,
    "speak-reply": true,
    "story-gap": true,
    "story-choice": true,
  } satisfies Record<Exclude<QuizFormat, "flashcard">, true>),
);

export function wilsonInterval(right: number, answers: number, z = 1.96): { low: number; high: number } {
  if (answers <= 0) return { low: 0, high: 1 };
  const share = right / answers;
  const z2 = z * z;
  const centre = (share + z2 / (2 * answers)) / (1 + z2 / answers);
  const half = (z * Math.sqrt((share * (1 - share)) / answers + z2 / (4 * answers * answers))) / (1 + z2 / answers);
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

function count<K>(map: Map<K, [number, number]>, key: K, right: boolean): void {
  const [answers, rightCount] = map.get(key) ?? [0, 0];
  map.set(key, [answers + 1, rightCount + (right ? 1 : 0)]);
}

function tally(answers: number, right: number): Tally {
  return { answers, right, accuracy: answers > 0 ? right / answers : null };
}

function memoryBefore(row: LoggedQuizAnswer) {
  if (row.stability_before == null) return { stability: 0, repetitions: 0 };
  const after = row.repetitions_after ?? 0;
  return {
    stability: row.stability_before,
    repetitions: row.repetitions_before ?? (row.rating === "again" ? after : Math.max(after - 1, 0)),
  };
}

function pool(bands: readonly Tally[]): { answers: number; right: number } {
  return bands.reduce((sum, band) => ({ answers: sum.answers + band.answers, right: sum.right + band.right }), {
    answers: 0,
    right: 0,
  });
}

function capPerLearner<T extends { row: LoggedQuizAnswer }>(answers: readonly T[], cap: number): T[] {
  const byLearner = new Map<string, T[]>();
  for (const answer of answers) {
    const theirs = byLearner.get(answer.row.user_id) ?? [];
    theirs.push(answer);
    byLearner.set(answer.row.user_id, theirs);
  }
  const kept = new Set<T>();
  for (const theirs of byLearner.values()) {
    if (theirs.length <= cap) theirs.forEach((answer) => kept.add(answer));
    else for (let i = 0; i < cap; i++) kept.add(theirs[Math.floor((i * theirs.length) / cap)]);
  }
  return answers.filter((answer) => kept.has(answer));
}

function bandEdges(from: number, to: number | null): Array<{ from: number; to: number | null }> {
  const edges: Array<{ from: number; to: number | null }> = [];
  let low = from;
  for (let i = 1; i <= 12; i++) {
    const high = from * Math.SQRT2 ** i;
    if (to != null && high >= to) {
      edges.push({ from: low, to });
      return edges;
    }
    edges.push({ from: low, to: high });
    low = high;
  }
  edges.push({ from: low, to });
  return edges;
}

function nextThreshold(index: number): number | null {
  const here = BOUNDARIES[index];
  const next = BOUNDARIES.slice(index + 1).find((b) => b.direction === here.direction);
  return next ? LADDER_THRESHOLDS[next.name] : null;
}

export function reportQuizLadder(rows: readonly LoggedQuizAnswer[], options: ReportOptions = {}): QuizLadderReport {
  const target = options.target ?? 0.85;
  const minAnswers = options.minAnswers ?? 30;
  const minBandAnswers = options.minBandAnswers ?? 10;
  const minLearners = options.minLearners ?? 5;
  const maxPerLearner = options.maxPerLearner ?? 50;

  const steps = new Map<number, [number, number]>();
  const formats = new Map<string, [number, number]>();
  const onLadder: Array<{ row: LoggedQuizAnswer; stability: number; right: boolean }> = [];
  let unrecorded = 0;
  let unknown = 0;
  let fallback = 0;
  let offLadder = 0;

  for (const row of rows) {
    if (row.quiz_step == null || !row.quiz_format || !row.rating) {
      unrecorded++;
      continue;
    }
    if (
      !ASKED_FORMATS.has(row.quiz_format) ||
      !Number.isInteger(row.quiz_step) ||
      row.quiz_step < 1 ||
      row.quiz_step > QUIZ_STEP_COUNT
    ) {
      unknown++;
      continue;
    }
    const right = RIGHT.has(row.rating);
    count(steps, row.quiz_step, right);
    count(formats, row.quiz_format, right);

    const memory = memoryBefore(row);
    const rung = rungForMemory(memory, row.direction);
    if (rung.step !== row.quiz_step) offLadder++;
    else if (rung.format !== row.quiz_format) fallback++;
    else onLadder.push({ row, stability: memory.stability, right });
  }

  const thresholds = BOUNDARIES.map((boundary, index): ThresholdReport => {
    const current = LADDER_THRESHOLDS[boundary.name];
    const at = capPerLearner(
      onLadder.filter((a) => a.row.direction === boundary.direction && a.row.quiz_step === boundary.step),
      maxPerLearner,
    );
    const learners = new Set(at.map((a) => a.row.user_id)).size;
    const bands = bandEdges(current, nextThreshold(index)).map((edge) => {
      const inBand = at.filter((a) => a.stability >= edge.from && (edge.to == null || a.stability < edge.to));
      return { ...edge, ...tally(inBand.length, inBand.filter((a) => a.right).length) };
    });

    const clearlyMissed = (band: Tally) =>
      band.answers >= minBandAnswers && wilsonInterval(band.right, band.answers).high < target;

    let settles: number | null = null;
    for (let i = 0; i < bands.length; i++) {
      const above = pool(bands.slice(i));
      if (
        bands[i].answers >= minBandAnswers &&
        above.answers >= minAnswers &&
        above.right / above.answers >= target &&
        !bands.slice(i).some(clearlyMissed)
      ) {
        settles = i;
        break;
      }
    }

    const missedBelow = (to: number) => {
      const below = pool(bands.slice(0, to));
      return below.answers >= minBandAnswers && wilsonInterval(below.right, below.answers).high < target;
    };
    const verdict: ThresholdVerdict =
      at.length < minAnswers || learners < minLearners
        ? "too-few"
        : settles === 0
          ? "hold"
          : settles != null
            ? missedBelow(settles)
              ? "raise"
              : "unclear"
            : missedBelow(bands.length)
              ? "never-settles"
              : "unclear";
    const settlesAt = verdict === "hold" || verdict === "raise" ? bands[settles!].from : null;
    return {
      ...boundary,
      current,
      answers: at.length,
      learners,
      bands,
      settlesAt,
      proposed: verdict === "hold" ? current : verdict === "raise" ? round(settlesAt!) : null,
      verdict,
    };
  });

  return {
    target,
    minAnswers,
    minLearners,
    rows: rows.length,
    learners: new Set(rows.map((row) => row.user_id)).size,
    unrecorded,
    unknown,
    onLadder: onLadder.length,
    fallback,
    offLadder,
    byStep: [...steps.entries()].sort(([a], [b]) => a - b).map(([step, [answers, right]]) => ({ step, ...tally(answers, right) })),
    byFormat: [...formats.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([format, [answers, right]]) => ({ format, ...tally(answers, right) })),
    thresholds,
  };
}

function round(days: number): number {
  return Math.round(days * 10) / 10;
}

const percent = (accuracy: number | null) => (accuracy == null ? "  —" : `${Math.round(accuracy * 100)}%`.padStart(4));

export function formatQuizLadderReport(report: QuizLadderReport): string {
  const lines = [
    `Quiz ladder report: ${report.rows} reviews read; ${report.onLadder} on the ladder, ${report.fallback} fallbacks, ` +
      `${report.offLadder} off it, ${report.unrecorded} unrecorded, ${report.unknown} unknown. ${report.learners} learners.`,
    `Target: ${Math.round(report.target * 100)}% right; minimum ${report.minAnswers} answers from ${report.minLearners} learners.`,
    "",
    "By step (as asked):",
    ...report.byStep.map((s) => `  step ${String(s.step).padStart(2)}  ${percent(s.accuracy)}  of ${s.answers}`),
    "",
    "By format:",
    ...report.byFormat.map((f) => `  ${f.format.padEnd(16)} ${percent(f.accuracy)}  of ${f.answers}`),
  ];
  return lines.join("\n");
}
