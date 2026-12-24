/**
 * Talk for a minute: what to ask, how long to aim for, and how one take
 * compares with the last.
 *
 * No score and no bands. The learner is measured against their own earlier
 * take, which is the only comparison these figures support.
 */
import type { FluencyMetrics } from "../../supabase/functions/_shared/fluencyMetricsCore";

/** The hard end of a take. The page is called "a minute". */
export const MAX_TAKE_SECONDS = 60;
/** Thinking time before the clock. It can be skipped. */
export const PLAN_SECONDS = 20;
/** Questions on the page at once. */
export const PROMPTS_SHOWN = 4;

export interface MonologuePrompt {
  topic_ar: string;
  /** Drawn big beside the topic. */
  topic_en: string;
  question_en: string;
  question_ar: string;
  /** Openings to lean on, in English. */
  starters: string[];
}

export interface MonologueFeedback {
  praise_ar: string;
  corrections: { said: string; better: string; kind: string; note_ar: string }[];
  better_version: string | null;
  better_version_ar: string | null;
}

export interface MonologueResult {
  attemptId: string | null;
  transcript: string;
  metrics: FluencyMetrics;
  timingsAvailable: boolean;
  feedback: MonologueFeedback | null;
}

type Stage = "a" | "b" | "c";

const stageOf = (cefr: string | null | undefined): Stage => {
  const first = cefr?.trim().toLowerCase()[0];
  return first === "b" || first === "c" ? first : "a";
};

/** How long to aim for. Stopping sooner is fine, and a take ends itself at the minute. */
export function aimSeconds(cefr: string | null | undefined): number {
  if (stageOf(cefr) !== "a") return MAX_TAKE_SECONDS;
  return cefr?.trim().toUpperCase().startsWith("A2") ? 45 : 30;
}

const p = (
  topic_ar: string,
  topic_en: string,
  question_en: string,
  question_ar: string,
  ...starters: string[]
): MonologuePrompt => ({ topic_ar, topic_en, question_en, question_ar, starters });

const BANK: Record<Stage, MonologuePrompt[]> = {
  a: [
    p("صباحك", "Morning", "What do you do every morning?", "ماذا تفعل كل صباح؟", "I wake up at...", "Then I...", "After that..."),
    p("الأكل", "Food", "What food do you like, and who cooks it?", "ما الأكل الذي تحبه، ومن يطبخه؟", "I really like...", "My mother makes...", "We eat it with..."),
    p("عائلتك", "Family", "Tell me about your family.", "حدّثني عن عائلتك.", "There are ... people in my family.", "My brother is...", "We usually..."),
    p("بيتك", "Home", "What is your home like?", "كيف هو بيتك؟", "I live in...", "It has...", "My favourite room is..."),
    p("يوم العطلة", "Weekend", "What do you do on your day off?", "ماذا تفعل في يوم عطلتك؟", "On my day off, I...", "I like to...", "Sometimes I..."),
    p("صديقك", "Friend", "Tell me about a good friend.", "حدّثني عن صديق عزيز.", "My friend's name is...", "He is... / She is...", "We like to..."),
    p("مدينتك", "City", "What can people do in your city?", "ماذا يمكن للناس أن يفعلوا في مدينتك؟", "In my city, you can...", "There is a...", "It is good for..."),
    p("يومك أمس", "Yesterday", "What did you do yesterday?", "ماذا فعلت أمس؟", "Yesterday I went to...", "I saw...", "In the evening I..."),
  ],
  b: [
    p("رحلة", "Trip", "Tell me about a trip you still remember. What happened?", "حدّثني عن رحلة ما زلت تذكرها. ماذا حدث فيها؟", "A few years ago, I went to...", "The best part was...", "What I remember most is..."),
    p("عملك أو دراستك", "Work", "What do you like and dislike about your work or studies?", "ما الذي يعجبك وما الذي لا يعجبك في عملك أو دراستك؟", "What I like most is...", "The hard part is...", "If I could change one thing..."),
    p("هاتفك", "Phone", "Would your life be better with less time on your phone? Why?", "هل ستكون حياتك أفضل لو قلّ وقتك على الهاتف؟ ولماذا؟", "To be honest, I...", "On the one hand...", "I think it would..."),
    p("مهارة", "Skill", "What is something you learned to do, and how did you learn it?", "ما الشيء الذي تعلّمته، وكيف تعلّمته؟", "I taught myself to...", "At first, it was...", "Now I can..."),
    p("ضيف في مدينتك", "Visitor", "A visitor has one day in your city. Where should they go, and why?", "زائر عنده يوم واحد في مدينتك. أين يذهب ولماذا؟", "I would start with...", "You have to try...", "In the evening..."),
    p("عادة تغيّرها", "Habit", "What habit would you like to change, and what makes it hard?", "ما العادة التي تريد أن تغيّرها، وما الذي يصعّب ذلك؟", "I have been trying to...", "The problem is that...", "Next month I am going to..."),
    p("قرار", "Choice", "Tell me about a decision you are glad you made.", "حدّثني عن قرار أنت سعيد به.", "I had to choose between...", "In the end, I decided to...", "I am glad because..."),
    p("فيلم أو مسلسل", "Film", "Tell me the story of a film or series you enjoyed.", "احكِ لي قصة فيلم أو مسلسل أعجبك.", "It is about...", "At the beginning...", "I liked it because..."),
  ],
  c: [
    p("رأي تغيّر", "Opinion", "What is something you used to believe but no longer do? What changed your mind?", "ما الشيء الذي كنت تؤمن به ولم تعد كذلك؟ وما الذي غيّر رأيك؟", "I used to be convinced that...", "What changed my mind was...", "Looking back..."),
    p("النجاح", "Success", "How has your idea of success changed over the years?", "كيف تغيّرت نظرتك إلى النجاح مع السنين؟", "When I was younger...", "These days I would say...", "That is not to say that..."),
    p("المدن", "Cities", "Is it better to grow up in a big city or a small town? Argue for one.", "هل الأفضل أن يكبر الإنسان في مدينة كبيرة أم بلدة صغيرة؟ دافع عن أحدهما.", "I would argue that...", "People often say..., but...", "On balance..."),
    p("التقنية", "Tech", "Which technology has done more harm than good, in your view?", "أي تقنية ضررها أكثر من نفعها في رأيك؟", "It might sound strange, but...", "The trouble with it is...", "Having said that..."),
    p("نصيحة", "Advice", "What is the best or worst advice you have ever been given?", "ما أفضل نصيحة أو أسوأ نصيحة سمعتها؟", "Someone once told me...", "At the time, I...", "It turned out that..."),
    p("لغتان", "Language", "Are you a slightly different person in another language? How?", "هل تصبح شخصاً مختلفاً قليلاً حين تتكلّم لغة أخرى؟ كيف؟", "In English, I tend to...", "What I miss is...", "I suppose it comes down to..."),
    p("مشكلة في مدينتك", "Problem", "If you ran your city for a year, what would you fix first?", "لو أدرت مدينتك سنة، فما أول شيء تصلحه؟", "The first thing I would do is...", "It would not be easy, because...", "In the long run..."),
    p("سوء فهم", "Mix-up", "Describe a misunderstanding you had with someone. How did it end?", "صف سوء فهم وقع بينك وبين شخص. كيف انتهى؟", "It all started when...", "What I meant was...", "We ended up..."),
  ],
};

/** The bank's questions for a level, starting from `page`, wrapping round. */
export function promptsFor(cefr: string | null | undefined, page = 0): MonologuePrompt[] {
  const bank = BANK[stageOf(cefr)];
  const start = page * PROMPTS_SHOWN;
  return Array.from({ length: PROMPTS_SHOWN }, (_, i) => bank[(start + i) % bank.length]);
}

/** 75 → "1:15" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export type FigureKey = "wordsPerMinute" | "wordCount" | "pausesPerMinute" | "fillerCount";

export interface Comparison {
  key: FigureKey;
  before: number;
  now: number;
  change: "better" | "worse" | "same";
}

/** What counts as movement. Under this two takes by the same person differ anyway. */
const NOTICEABLE: Record<FigureKey, number> = { wordsPerMinute: 5, wordCount: 5, pausesPerMinute: 1, fillerCount: 1 };
const LOWER_IS_BETTER: ReadonlySet<FigureKey> = new Set(["pausesPerMinute", "fillerCount"]);

/** A stored `metrics` value, read defensively: rows outlive the code that wrote them. */
export function figure(metrics: unknown, key: FigureKey): number | null {
  const value = metrics && typeof metrics === "object" ? (metrics as Record<string, unknown>)[key] : null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** This take beside the one before it. A figure either take lacks is left out. */
export function compareTakes(before: unknown, now: unknown): Comparison[] {
  return (Object.keys(NOTICEABLE) as FigureKey[]).flatMap((key) => {
    const a = figure(before, key);
    const b = figure(now, key);
    if (a === null || b === null) return [];
    const gain = LOWER_IS_BETTER.has(key) ? a - b : b - a;
    const change = Math.abs(gain) < NOTICEABLE[key] ? "same" : gain > 0 ? "better" : "worse";
    return [{ key, before: a, now: b, change }];
  });
}
