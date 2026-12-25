import { z } from "zod";
import { GRAMMAR_CATEGORY_IDS } from "../../supabase/functions/_shared/grammarTaxonomy";

/**
 * The shape of an authored lesson: what `curriculum/english/units/*.json` is
 * written in, and what `lessons.content` holds.
 *
 * One definition for the author's check, the seed compiler and the player, so
 * a lesson that passes the tests is a lesson the player can show. The database
 * column is JSON, so the player parses it too (`parseLessonContent`) and falls
 * back to the plain word lesson rather than half-rendering a bad one.
 */

const text = z.string().trim().min(1);

/** Whose voice a speaker has. The accents are the ones this learner meets. */
export const LESSON_VOICES = ["us-f", "us-m", "gb-f", "gb-m", "in-f", "in-m", "ph-f", "ph-m"] as const;
export type LessonVoice = (typeof LESSON_VOICES)[number];

/** Arabic-transfer errors, named in plans/2026-12-03-hikaya-adapt.md. G5 was dropped. */
export const GAP_CODES = ["G1", "G2", "G3", "G4", "G6", "G7"] as const;

const choice = z
  .object({
    type: z.literal("choice"),
    /** English with `___` where the answer goes, or a whole English question. */
    prompt: text,
    /** What the sentence means, when the English alone is ambiguous. */
    ar: text.optional(),
    options: z.array(text).min(2).max(4),
    answer: z.number().int().min(0),
    /** Why it is right, in simple Arabic. */
    why: text,
  })
  .strict();

const order = z
  .object({
    type: z.literal("order"),
    /** The Arabic to say. */
    ar: text,
    /** The English sentence, whose words are dealt out shuffled. */
    answer: text,
    why: text,
  })
  .strict();

export const exerciseSchema = z.discriminatedUnion("type", [choice, order]);
export type LessonExercise = z.infer<typeof exerciseSchema>;

const dialogueSchema = z
  .object({
    speakers: z.array(z.object({ name: text, voice: z.enum(LESSON_VOICES) }).strict()).min(1).max(3),
    lines: z.array(z.object({ s: z.number().int().min(0), en: text, ar: text }).strict()).min(6).max(14),
    /** Asked after listening, before the words are shown. In Arabic: it tests the ear, not reading. */
    questions: z
      .array(z.object({ q: text, options: z.array(text).length(3), answer: z.number().int().min(0).max(2) }).strict())
      .min(2)
      .max(3),
  })
  .strict();

const grammarSchema = z
  .object({
    category: z.enum(GRAMMAR_CATEGORY_IDS),
    title: text,
    titleAr: text,
    explain: z.array(text).min(1).max(4),
    examples: z.array(z.object({ en: text, ar: text }).strict()).min(3).max(5),
    /** The error Arabic leads to, beside the English. */
    mistake: z.object({ wrong: text, right: text, why: text }).strict(),
    practice: z.array(exerciseSchema).min(6).max(8),
  })
  .strict();

const soundSchema = z
  .object({
    title: text,
    titleAr: text,
    explain: text,
    /** Words or short phrases to hear and repeat. */
    examples: z.array(z.object({ en: text, note: text.optional() }).strict()).min(3).max(6),
  })
  .strict();

/** The lesson's explanations as one dialect would say them, line for line with the simple Arabic. */
const dialectSchema = z
  .object({
    /** True once a native speaker of the dialect has read it. */
    reviewed: z.boolean(),
    grammar: z.array(text).min(1).max(4),
    mistake: text,
    sound: text,
  })
  .strict();

/** What `lessons.content` holds. The words are rows of their own. */
export const lessonContentSchema = z
  .object({
    scene: text,
    canDo: z.array(z.object({ en: text, ar: text }).strict()).min(2).max(3),
    dialogue: dialogueSchema,
    grammar: grammarSchema,
    sound: soundSchema,
    /** Optional: a lesson without a dialect is explained in simple Arabic. */
    dialects: z.object({ Gulf: dialectSchema, Egyptian: dialectSchema, Yemeni: dialectSchema }).partial().strict().optional(),
    /** Said aloud first, then checked against the model. */
    speak: z.array(z.object({ ar: text, en: text }).strict()).min(3).max(5),
    tryIt: z.array(text).min(2).max(3),
  })
  .strict();
export type LessonContent = z.infer<typeof lessonContentSchema>;

export const lessonWordSchema = z
  .object({
    en: text,
    /** Simple Arabic any reader knows. */
    ar: text,
    /** Only where people in that dialect would say something else. */
    gulf: text.optional(),
    egyptian: text.optional(),
    yemeni: text.optional(),
    ex: text,
    exAr: text,
    note: text.optional(),
  })
  .strict();
export type LessonWord = z.infer<typeof lessonWordSchema>;

export const unitSchema = z
  .object({
    /** Permanent. Progress and review cards hang from it; never rename or reuse one. */
    key: z.string().regex(/^en-(a1|a2|b1)-\d{2}$/),
    stage: z.number().int().min(1).max(3),
    number: z.number().int().min(1).max(10),
    title: text,
    titleAr: text,
    minutes: z.number().int().min(10).max(30),
    gaps: z.array(z.enum(GAP_CODES)),
    words: z.array(lessonWordSchema).min(12).max(16),
  })
  .strict()
  .merge(lessonContentSchema)
  .strict();
export type CurriculumUnit = z.infer<typeof unitSchema>;

export function parseLessonContent(value: unknown): LessonContent | null {
  if (!value) return null;
  const parsed = lessonContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The words of a sentence as tiles, end punctuation kept on its word. */
export const sentenceTiles = (sentence: string): string[] => sentence.trim().split(/\s+/);
