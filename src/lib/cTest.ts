/**
 * The longer reading check: a C-test.
 *
 * The second half of every second word is missing and the learner restores it.
 * Filling the gaps needs vocabulary, grammar and the thread of the text at
 * once, which is why a few short passages say a lot about reading level.
 *
 * The usual construction: the first sentence stays whole; after it, every
 * second word of three letters or more (four in the harder passages) is cut, keeping the larger half. Names
 * and numbers are never cut, because nothing in the text gives them away.
 *
 * The result is an estimate and it advises. Nothing here changes the level the
 * lessons use.
 *
 * Pure, and the passages are our own, so the whole test works offline.
 */

export const LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type CLevel = (typeof LEVELS)[number];

export interface Passage {
  level: CLevel;
  /** What it is about, in Arabic: help with the thread, not with the words. */
  title: string;
  text: string;
  /** Shortest word to cut. Harder passages leave "the" and "for" alone, so the gaps ask for more. */
  minWord?: number;
  /** Another word that starts with the same letters and also fits, by the word it stands for. */
  accept?: Readonly<Record<string, readonly string[]>>;
}

export interface Gap {
  /** The part shown. */
  stem: string;
  /** The part to type. */
  answer: string;
  word: string;
  accepted: readonly string[];
}

/**
 * The passage as it is laid out: text as it stands, and the cut words. A cut
 * word carries its own punctuation, so a line never breaks inside it.
 */
export type Piece = { text: string } | { gap: number; before: string; after: string };

export interface CTestPassage {
  level: CLevel;
  title: string;
  pieces: Piece[];
  gaps: Gap[];
}

export interface PassageScore {
  level: CLevel;
  correct: number;
  total: number;
  percent: number;
  results: boolean[];
}

export const GAPS_PER_PASSAGE = 12;
/** A passage counts as read at its level from here. */
export const PASS_PERCENT = 60;
/** Under this the next passage would only be discouraging, so the test stops. */
export const STOP_PERCENT = 35;

export const PASSAGES: readonly Passage[] = [
  {
    level: "A1",
    title: "يوم سارة",
    text: "Sara lives in a small town near the sea. Every morning she gets up at seven and makes coffee for her mother. Then she walks to work with her friend. They work in a big shop and sell clothes for children. On Friday the shop is closed, so Sara cooks lunch for the whole family.",
  },
  {
    level: "A2",
    title: "رحلة بالقطار",
    text: "Last summer I went to visit my brother in another city. I took the train because it was cheaper than flying. The journey was long, but I sat next to the window and looked at the mountains. When I arrived, my brother was waiting for me at the station. We were both hungry, so we found a small restaurant and ordered fish.",
    accept: { next: ["near"] },
  },
  {
    level: "B1",
    title: "درّاجة إلى العمل",
    text: "Two years ago I stopped driving to work and bought a bicycle. At first my friends thought it was a strange idea, because our city is famous for its traffic. After a few weeks, however, I noticed that I was sleeping better and spending less money. The only real problem is the weather. If it rains heavily, I usually leave the bicycle at home and take the bus instead.",
  },
  {
    level: "B2",
    minWord: 4,
    title: "النوم",
    text: "Most adults need between seven and nine hours of sleep a night. Although many people claim they can manage with far less, research suggests that they simply become used to feeling tired. Lack of sleep affects our ability to concentrate, and it also makes us more likely to catch common illnesses. Experts therefore recommend going to bed at the same time every day, even at weekends, and keeping screens out of the bedroom.",
  },
  {
    level: "C1",
    minWord: 4,
    title: "المدن والسيارات",
    text: "For most of the last century, cities were designed around the needs of drivers. Planners assumed that wider roads would reduce congestion, yet the evidence points in the opposite direction: additional lanes tend to attract additional traffic. Several cities have consequently begun to reverse the process, turning busy streets into public spaces. Local shop owners were initially reluctant to support these changes, fearing a sharp decline in sales. In practice, however, visitors who arrive on foot tend to stay longer.",
  },
];

/** Letters at the start of a token, and what follows them. */
const WORD = /^([^A-Za-z]*)([A-Za-z]+)(.*)$/;

export function buildPassage({ level, title, text, minWord = 3, accept = {} }: Passage, maxGaps = GAPS_PER_PASSAGE): CTestPassage {
  const pieces: Piece[] = [];
  const gaps: Gap[] = [];
  const add = (more: string) => {
    const last = pieces.at(-1);
    if (last && "text" in last) last.text += more;
    else pieces.push({ text: more });
  };

  let firstSentence = true;
  let startsSentence = true;
  let cutNext = false;
  for (const token of text.split(" ")) {
    const [, before = token, word = "", after = ""] = WORD.exec(token) ?? [];
    const isName = !startsSentence && /^[A-Z]/.test(word) && word !== "I";
    const cuttable = !firstSentence && word.length >= minWord && !isName;
    if (cuttable) cutNext = !cutNext;
    if (cuttable && cutNext && gaps.length < maxGaps) {
      const keep = Math.ceil(word.length / 2);
      pieces.push({ gap: gaps.length, before, after });
      gaps.push({ stem: word.slice(0, keep), answer: word.slice(keep), word, accepted: accept[word] ?? [] });
      add(" ");
    } else {
      add(`${token} `);
    }
    startsSentence = /[.!?]$/.test(token);
    if (startsSentence) firstSentence = false;
  }
  return { level, title, pieces, gaps };
}

const clean = (s: string) => s.toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/[^a-z']/g, "");

/** Case, spaces and stray punctuation do not count, and neither does typing the whole word again. */
export function gapMatches(gap: Gap, typed: string): boolean {
  const given = clean(typed);
  if (!given) return false;
  const stem = clean(gap.stem);
  return [gap.word, ...gap.accepted].some((word) => {
    const whole = clean(word);
    return given === whole || stem + given === whole;
  });
}

export function scorePassage(passage: CTestPassage, answers: readonly string[]): PassageScore {
  const results = passage.gaps.map((gap, i) => gapMatches(gap, answers[i] ?? ""));
  const correct = results.filter(Boolean).length;
  const total = passage.gaps.length;
  return { level: passage.level, correct, total, percent: total === 0 ? 0 : Math.round((correct / total) * 100), results };
}

export const shouldStop = (score: PassageScore): boolean => score.percent < STOP_PERCENT;

export interface CTestOutcome {
  /** 0–100 over all five passages. One that was not reached counts as empty. */
  score: number;
  /** The last level passed without a miss before it. Null when even the first was not. */
  level: CLevel | null;
}

export function outcomeOf(scores: readonly PassageScore[]): CTestOutcome {
  const firstMiss = scores.findIndex((s) => s.percent < PASS_PERCENT);
  const passed = firstMiss === -1 ? scores.length : firstMiss;
  return {
    score: Math.round(scores.reduce((sum, s) => sum + s.percent, 0) / LEVELS.length),
    level: passed > 0 ? scores[passed - 1].level : null,
  };
}

/** Above, below or at the level the lessons use now. Null when there is nothing to compare. */
export function compareLevels(estimate: CLevel | null, current: string | null | undefined): "higher" | "lower" | "same" | null {
  if (!current) return null;
  const order: readonly string[] = [...LEVELS, "C2"];
  const now = order.indexOf(current.trim().toUpperCase().slice(0, 2));
  if (now === -1) return null;
  const at = estimate === null ? -1 : order.indexOf(estimate);
  // C2 is above the hardest passage, so a C1 here says nothing against it. The
  // same goes for A1 and a first passage that was missed.
  if (estimate === "C1" && now >= at) return "same";
  if (estimate === null && now === 0) return "same";
  return at > now ? "higher" : at < now ? "lower" : "same";
}
