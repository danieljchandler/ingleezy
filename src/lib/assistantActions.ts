/**
 * The browser's side of the assistant's action cards: what each one says and
 * where it goes.
 *
 * The server checked the action already (`_shared/assistantActionsCore`). This
 * is a second, separate check, because this is the side that navigates and
 * writes: an action with no card here is not drawn, and a door only opens an
 * address both lists know.
 */
import type { AssistantAction, RoleplayScene } from "../../supabase/functions/_shared/assistantActionsCore";
import { ASK_MODE_ROUTES } from "../../supabase/functions/_shared/assistantActionsCore";
import { FOUNDATION, SKILLS } from "@/lib/surfaces";

export type { AssistantAction, RoleplayScene };

interface CardBase {
  key: string;
  title: string;
  detail?: string;
}

export type ActionCard =
  | (CardBase & { kind: "open"; to: string; state?: { askQuery: string } })
  | (CardBase & { kind: "review"; to: string })
  | (CardBase & { kind: "save"; english: string; arabic: string })
  | (CardBase & { kind: "scene"; scene: RoleplayScene });

/** Doors that are not an activity on a skill page. */
const EXTRA_DOORS: Record<string, { label: string; description: string }> = {
  "/today": { label: "خطة اليوم", description: "ما ينتظرك اليوم" },
  "/recap": { label: "خلاصة يومك", description: "راجع يومك مع المعلّم" },
  "/progress": { label: "تقدّمك", description: "مستواك وسلسلتك وشاراتك" },
  "/placement": { label: "اختبار المستوى", description: "اعرف مستواك في دقائق" },
  "/placement/c-test": { label: "اختبار المستوى السريع", description: "أكمل الحروف الناقصة" },
  "/add": { label: "أضف محتوى", description: "فيديو أو درس أو نص" },
  "/settings": { label: "الإعدادات", description: "لهجتك وتذكيراتك ولغة الواجهة" },
  "/how-do-i-say": { label: "كيف أقول؟", description: "اكتب بالعربية واعرف كيف يُقال" },
  "/translate": { label: "اشرح نصاً إنجليزياً", description: "شرح جملة بجملة بلهجتك" },
  "/culture-guide": { label: "الثقافة", description: "ما اللائق، وأين" },
};

function doorFor(to: string): { label: string; description: string } | null {
  if (to in EXTRA_DOORS) return EXTRA_DOORS[to];
  for (const page of [...SKILLS, FOUNDATION]) {
    const activity = page.activities.find((a) => a.to === to && a.requires !== "admin");
    if (activity) return activity;
  }
  return null;
}

/** The card for one action, or null for one this side does not know. */
export function actionCard(action: AssistantAction): ActionCard | null {
  switch (action.type) {
    case "start_review":
      return { kind: "review", key: "review", to: "/review", title: "راجع بطاقاتك" };
    case "open_tool": {
      const door = doorFor(action.to);
      if (!door) return null;
      const query = ASK_MODE_ROUTES.includes(action.to) ? action.query : undefined;
      return {
        kind: "open",
        key: `open:${action.to}`,
        to: action.to,
        title: door.label,
        detail: query ?? door.description,
        // The Ask pages take a question this way, never in the address.
        state: query ? { askQuery: query } : undefined,
      };
    }
    case "open_clip":
      return { kind: "open", key: `clip:${action.id}`, to: `/discover/${action.id}`, title: "شاهد المقطع", detail: action.title };
    case "save_word":
      return { kind: "save", key: `save:${action.english}`, title: action.english, english: action.english, arabic: action.arabic };
    case "start_scene": {
      const { type: _type, ...scene } = action;
      return { kind: "scene", key: "scene", title: scene.title, detail: scene.goal, scene };
    }
    default:
      return null;
  }
}

export const actionCards = (actions: readonly AssistantAction[]): ActionCard[] =>
  actions.flatMap((action) => actionCard(action) ?? []);
