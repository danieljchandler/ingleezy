/**
 * The scenes the Ask AI chat offers, and where one sits in the conversation.
 *
 * The catalogue is static on purpose: writing scenes with a model would cost a
 * call before the learner has said a word. Each has a smaller goal for a
 * beginner. A scene the learner asks for in their own words comes from the
 * server as a `start_scene` card instead.
 */
import type { RoleplayScene, SceneDebrief, SceneMessage } from "../../supabase/functions/_shared/roleplaySceneCore";

export type { RoleplayScene };

export interface ScenePreset {
  key: string;
  /** Its English name, drawn on the row. */
  word: string;
  scene: RoleplayScene;
}

export type DebriefState =
  | { kind: "loading" }
  | { kind: "failed" }
  /** Ended before the learner said anything. */
  | { kind: "empty" }
  | { kind: "ready"; debrief: SceneDebrief };

/** A scene in the open chat: `start` is the learner's opening line, `end` (exclusive) is set once it is over. */
export interface SceneRun {
  id: number;
  scene: RoleplayScene;
  start: number;
  end?: number;
  debrief?: DebriefState;
}

const isBeginner = (level: string) => /^A[12]$/i.test(level);

export function scenePresets(level: string): ScenePreset[] {
  const easy = isBeginner(level);
  return [
    {
      key: "cafe",
      word: "Coffee",
      scene: {
        title: "في المقهى",
        setting: "a busy coffee shop in London, mid-morning",
        role: "the barista",
        goal: easy ? "اطلب مشروباً واسأل عن سعره" : "اطلب لشخصين، وغيّر أحد الطلبين، ثم اطلب الفاتورة",
      },
    },
    {
      key: "airport",
      word: "Airport",
      scene: {
        title: "في المطار",
        setting: "passport control at a large airport",
        role: "the immigration officer",
        goal: easy ? "قل لماذا جئت وكم يوماً ستبقى" : "اشرح سبب زيارتك وأين ستقيم وماذا تعمل",
      },
    },
    {
      key: "hotel",
      word: "Hotel",
      scene: {
        title: "في الفندق",
        setting: "the front desk of a hotel, late in the evening",
        role: "the receptionist",
        goal: easy ? "استلم غرفتك واسأل عن موعد الفطور" : "اشرح مشكلة في غرفتك واطلب حلاً لها",
      },
    },
    {
      key: "interview",
      word: "Interview",
      scene: {
        title: "مقابلة عمل",
        setting: "a short, friendly job interview in an office",
        role: "the hiring manager",
        goal: easy ? "عرّف بنفسك وقل ماذا تعمل" : "تحدّث عن خبرتك واسأل سؤالاً واحداً عن الوظيفة",
      },
    },
    {
      key: "colleague",
      word: "Small talk",
      scene: {
        title: "زميل جديد",
        setting: "the kitchen at work, on a Monday morning",
        role: "a friendly colleague the learner has not met before",
        goal: easy ? "عرّف بنفسك واسأله عن عطلته" : "احكِ له عن عطلتك واتفقا على الغداء معاً",
      },
    },
  ];
}

/** The learner's opening line: what they asked for, in the chat's own words. */
export const sceneKickoff = (scene: RoleplayScene): string => `لنمثّل: ${scene.title}`;

/** Is message `index` a line of this scene, after the opening one? */
export const isSceneLine = (run: SceneRun, index: number): boolean =>
  index > run.start && (run.end === undefined || index < run.end);

/** Lines the learner wrote in the scene, the opening one aside. */
export const learnerTurns = (lines: readonly SceneMessage[]): number =>
  Math.max(0, lines.filter((m) => m.role === "user").length - 1);
