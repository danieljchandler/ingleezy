/**
 * Sound pairs: the English sounds an Arabic ear merges, and the word pairs
 * that hold everything else still.
 *
 * The method is Hikaya's (docs/language-learning-research-2026-09.md §5b
 * there): the learner names what they heard rather than judging "same or
 * different", the choices are written words, more than one voice says them, and
 * the programme ends, because gains level off.
 *
 * Every pair is a minimal pair in General American: one sound apart, whatever
 * the spelling. Left out on purpose are words with two readings ("live",
 * "close"), pairs some Americans merge (pin/pen, cot/caught), and slurs or
 * swear words one sound away from an ordinary word.
 *
 * Pure: no clock and no randomness the caller did not hand in.
 */

export interface Contrast {
  id: string;
  /** How the two sounds are written on the page. */
  a: string;
  b: string;
  title: string;
  /** What to listen for, in one or two short sentences. */
  cue: string;
  /** [a word with sound a, the same word with sound b] */
  pairs: readonly (readonly [string, string])[];
}

/** Roughly from what a beginner meets first to what stays hard longest. */
export const CONTRASTS: readonly Contrast[] = [
  {
    id: "p-b",
    a: "p",
    b: "b",
    title: "صوت p وصوت b",
    cue: "في p تسمع نفخة هواء بلا اهتزاز. في b يهتزّ الحلق مثل الباء.",
    pairs: [["pack", "back"], ["pin", "bin"], ["pear", "bear"], ["park", "bark"], ["path", "bath"], ["pig", "big"], ["cap", "cab"], ["rope", "robe"], ["pie", "buy"], ["pill", "bill"], ["lap", "lab"], ["pay", "bay"]],
  },
  {
    id: "ih-ee",
    a: "ship",
    b: "sheep",
    title: "i القصيرة وee الطويلة",
    cue: "في ship الصوت قصير ومرتخٍ. في sheep أطول، والشفتان مشدودتان مثل ابتسامة.",
    pairs: [["ship", "sheep"], ["sit", "seat"], ["bit", "beat"], ["fill", "feel"], ["hit", "heat"], ["rich", "reach"], ["chip", "cheap"], ["slip", "sleep"], ["bin", "bean"], ["pick", "peak"], ["lip", "leap"], ["grin", "green"], ["fit", "feet"]],
  },
  {
    id: "v-f",
    a: "v",
    b: "f",
    title: "صوت v وصوت f",
    cue: "الفم واحد في الصوتين. في v يهتزّ الحلق، وفي f هواء فقط مثل الفاء.",
    pairs: [["van", "fan"], ["vine", "fine"], ["leave", "leaf"], ["view", "few"], ["very", "ferry"], ["save", "safe"], ["vault", "fault"], ["prove", "proof"], ["believe", "belief"], ["vast", "fast"], ["veil", "fail"], ["halve", "half"]],
  },
  {
    id: "e-i",
    a: "bed",
    b: "bid",
    title: "e في bed وi في bid",
    cue: "في bed ينفتح الفم أكثر. في bid يبقى الفم أضيق والصوت أقصر.",
    pairs: [["bed", "bid"], ["desk", "disk"], ["left", "lift"], ["check", "chick"], ["bell", "bill"], ["set", "sit"], ["red", "rid"], ["head", "hid"], ["better", "bitter"], ["letter", "litter"], ["spell", "spill"], ["pet", "pit"]],
  },
  {
    id: "a-u",
    a: "cat",
    b: "cut",
    title: "a في cat وu في cut",
    cue: "في cat ينفتح الفم واسعاً إلى الجانبين. في cut صوت قصير من وسط الفم.",
    pairs: [["cat", "cut"], ["hat", "hut"], ["cap", "cup"], ["bag", "bug"], ["fan", "fun"], ["match", "much"], ["bad", "bud"], ["ran", "run"], ["track", "truck"], ["mad", "mud"], ["sang", "sung"], ["drank", "drunk"]],
  },
  {
    id: "e-ay",
    a: "pen",
    b: "pain",
    title: "e القصيرة وay",
    cue: "في pen صوت واحد قصير. في pain يتحرّك الصوت حتى ينتهي قريباً من الياء.",
    pairs: [["pen", "pain"], ["wet", "wait"], ["let", "late"], ["get", "gate"], ["men", "main"], ["sell", "sail"], ["test", "taste"], ["west", "waist"], ["pepper", "paper"], ["tell", "tail"], ["edge", "age"], ["fell", "fail"]],
  },
  {
    id: "o-aw",
    a: "boat",
    b: "bought",
    title: "o في boat وaw في bought",
    cue: "في boat تتحرّك الشفتان وتنضمّان في الآخر. في bought يبقى الفم مفتوحاً حتى النهاية.",
    pairs: [["boat", "bought"], ["coat", "caught"], ["low", "law"], ["so", "saw"], ["coal", "call"], ["hole", "hall"], ["bowl", "ball"], ["phone", "fawn"], ["pose", "pause"], ["woke", "walk"], ["row", "raw"], ["flow", "flaw"]],
  },
  {
    id: "u-oo",
    a: "full",
    b: "fool",
    title: "u القصيرة وoo الطويلة",
    cue: "في full الصوت قصير ومرتخٍ. في fool أطول، والشفتان مضمومتان مثل الواو.",
    pairs: [["full", "fool"], ["pull", "pool"], ["look", "Luke"], ["soot", "suit"], ["wood", "wooed"], ["stood", "stewed"], ["hood", "who'd"], ["could", "cooed"]],
  },
  {
    id: "ch-sh",
    a: "ch",
    b: "sh",
    title: "صوت ch وصوت sh",
    cue: "يبدأ ch بوقفة صغيرة كأن قبله تاء. أما sh فهواء متصل مثل الشين.",
    pairs: [["chair", "share"], ["chip", "ship"], ["watch", "wash"], ["catch", "cash"], ["chop", "shop"], ["cheap", "sheep"], ["chew", "shoe"], ["match", "mash"], ["ditch", "dish"], ["much", "mush"], ["witch", "wish"], ["chin", "shin"]],
  },
  {
    id: "th-s",
    a: "th",
    b: "s",
    title: "th في think وs في sink",
    cue: "في think طرف اللسان بين الأسنان مثل الثاء. في sink صفير واضح مثل السين.",
    pairs: [["think", "sink"], ["thick", "sick"], ["mouth", "mouse"], ["path", "pass"], ["thing", "sing"], ["thumb", "sum"], ["thank", "sank"], ["math", "mass"], ["worth", "worse"], ["faith", "face"], ["thigh", "sigh"], ["fourth", "force"]],
  },
  {
    id: "th-t",
    a: "th",
    b: "t",
    title: "th في three وt في tree",
    cue: "في three هواء متصل مثل الثاء. في tree وقفة ثم انفجار خفيف مثل التاء.",
    pairs: [["three", "tree"], ["thin", "tin"], ["thank", "tank"], ["both", "boat"], ["bath", "bat"], ["thought", "taught"], ["math", "mat"], ["tenth", "tent"], ["theme", "team"], ["thorn", "torn"], ["faith", "fate"], ["thread", "tread"]],
  },
  {
    id: "th-z",
    a: "th",
    b: "z",
    title: "th في breathe وz في breeze",
    cue: "في breathe اللسان بين الأسنان مثل الذال. في breeze أزيز مثل الزاي.",
    pairs: [["breathe", "breeze"], ["clothing", "closing"], ["teething", "teasing"], ["seethe", "seize"], ["writhe", "rise"], ["loathe", "lows"], ["bathe", "bays"], ["then", "Zen"]],
  },
  {
    id: "ng-n",
    a: "ng",
    b: "n",
    title: "ng في sing وn في sin",
    cue: "في sing ينتهي الصوت في آخر الفم بلا g واضحة. في sin ينتهي وطرف اللسان خلف الأسنان.",
    pairs: [["sing", "sin"], ["thing", "thin"], ["wing", "win"], ["rang", "ran"], ["sung", "sun"], ["king", "kin"], ["bang", "ban"], ["tongue", "ton"], ["rung", "run"], ["fang", "fan"], ["ping", "pin"], ["clang", "clan"]],
  },
];

/** Minutes of listening after which more adds little. */
export const MINUTES_PER_CONTRAST = 30;
/** Or this many answers, if nearly all of them were right. */
const SURE_ANSWERS = 60;
const SURE_ACCURACY = 0.95;
/** Days after finishing before a contrast is checked once more. */
export const RECHECK_AFTER_DAYS = 60;
export const ROUND_SIZE = 10;
/** A phone put down mid-question is not practice. */
const MAX_SECONDS_PER_ITEM = 20;

/** Different speakers of one accent, so the ear learns the sound and not the voice. */
export const VOICES = ["en-US-JennyNeural", "en-US-GuyNeural", "en-US-AriaNeural"] as const;
export type Voice = (typeof VOICES)[number];

export interface PerceptionItem {
  pair: readonly [string, string];
  /** Which of the pair is played. */
  answer: 0 | 1;
  voice: Voice;
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * One round. Each side is the answer half the time, so choosing the same
 * button throughout scores half and not more. A short list comes round again.
 */
export function buildRound(contrast: Contrast, random: () => number = Math.random, count = ROUND_SIZE): PerceptionItem[] {
  const order: (readonly [string, string])[] = [];
  while (order.length < count) order.push(...shuffled(contrast.pairs, random));
  const answers = shuffled(Array.from({ length: count }, (_, i) => (i % 2) as 0 | 1), random);
  const firstVoice = Math.floor(random() * VOICES.length);
  return answers.map((answer, i) => ({
    pair: order[i],
    answer,
    voice: VOICES[(firstVoice + i) % VOICES.length],
  }));
}

/** Seconds a round counts for, leaving out time away from the page. */
export function practisedSeconds(elapsedMs: number, items: number): number {
  return Math.min(Math.max(1, Math.round(elapsedMs / 1000)), items * MAX_SECONDS_PER_ITEM);
}

// ── Progress ────────────────────────────────────────────────────────────────

export interface ContrastProgress {
  contrast_id: string;
  attempts: number;
  correct: number;
  seconds: number;
  completed_at: string | null;
  resurfaced_at: string | null;
  resurface_attempts: number;
  resurface_correct: number;
}

export interface RoundResult {
  contrastId: string;
  attempts: number;
  correct: number;
  seconds: number;
}

export interface ContrastStatus {
  minutes: number;
  /** 0–100, or null before the first answer. */
  accuracy: number | null;
  done: boolean;
  /** Finished long enough ago to be worth one more check. */
  recheck: boolean;
}

const EMPTY = { attempts: 0, correct: 0, seconds: 0, completed_at: null, resurfaced_at: null, resurface_attempts: 0, resurface_correct: 0 };

export function statusOf(row: ContrastProgress | undefined, now: Date): ContrastStatus {
  const done = !!row?.completed_at;
  return {
    minutes: Math.floor((row?.seconds ?? 0) / 60),
    accuracy: row && row.attempts > 0 ? Math.round((row.correct / row.attempts) * 100) : null,
    done,
    recheck:
      done && !row.resurfaced_at && now.getTime() - Date.parse(row.completed_at!) >= RECHECK_AFTER_DAYS * 86_400_000,
  };
}

/**
 * The row after a round. A round adds and never resets. The check that comes
 * weeks after finishing is kept in its own figures, so what lasted can be told
 * from what was practised.
 */
export function addRound(row: ContrastProgress | undefined, round: RoundResult, now: Date): ContrastProgress {
  const before = { ...EMPTY, ...row, contrast_id: round.contrastId };
  if (statusOf(row, now).recheck) {
    return {
      ...before,
      resurfaced_at: now.toISOString(),
      resurface_attempts: before.resurface_attempts + round.attempts,
      resurface_correct: before.resurface_correct + round.correct,
    };
  }
  const attempts = before.attempts + round.attempts;
  const correct = before.correct + round.correct;
  const seconds = before.seconds + round.seconds;
  const finished =
    seconds >= MINUTES_PER_CONTRAST * 60 || (attempts >= SURE_ANSWERS && correct / attempts >= SURE_ACCURACY);
  return { ...before, attempts, correct, seconds, completed_at: before.completed_at ?? (finished ? now.toISOString() : null) };
}

/** What to open on: a check that is due, else the first contrast not finished. */
export function nextContrast(rows: Readonly<Record<string, ContrastProgress>>, now: Date): Contrast | undefined {
  return (
    CONTRASTS.find((c) => statusOf(rows[c.id], now).recheck) ?? CONTRASTS.find((c) => !statusOf(rows[c.id], now).done)
  );
}
