import { describe, expect, it } from "vitest";
import { ACTION_ROUTES, ASK_MODE_ROUTES } from "../../supabase/functions/_shared/assistantActionsCore";
import { FOUNDATION, SKILLS } from "@/lib/surfaces";
import { ROUTES } from "@/test/support/routes/manifest";
import { actionCard, actionCards } from "./assistantActions";

const CLIP = "11111111-1111-4111-8111-111111111111";

describe("action cards", () => {
  it("has a card with a name for every address the server may offer, and each is a real route", () => {
    const known = new Set(ROUTES.map((r) => r.path));
    for (const { to } of ACTION_ROUTES) {
      expect(actionCard({ type: "open_tool", to }), to).toMatchObject({ kind: "open", to, title: expect.any(String) });
      expect(known.has(to), `${to} is not in App.tsx`).toBe(true);
    }
  });

  it("lets the tutor offer every activity a learner has on the skill pages", () => {
    // /review has its own card, /ask is offered as its three modes, and the
    // camera is still behind the admin role.
    const offered = new Set(["/review", "/ask", ...ACTION_ROUTES.map((r) => r.to)]);
    const activities = [...SKILLS, FOUNDATION].flatMap((page) => page.activities).filter((a) => a.requires !== "admin");
    const missing = activities.map((a) => a.to).filter((to) => !offered.has(to));

    expect(missing, "add these to ACTION_ROUTES in _shared/assistantActionsCore.ts").toEqual([]);
  });

  it("opens nothing else, whatever arrives", () => {
    for (const to of ["https://evil.example", "//evil.example", "/admin", "/camera", "/today/../admin", ""]) {
      expect(actionCard({ type: "open_tool", to }), to).toBeNull();
    }
    expect(actionCard({ type: "wipe_account" } as never)).toBeNull();
  });

  it("hands a question to an Ask page in router state, and to no other page", () => {
    expect(actionCard({ type: "open_tool", to: ASK_MODE_ROUTES[0], query: "تعبان" })).toMatchObject({
      state: { askQuery: "تعبان" },
      detail: "تعبان",
    });
    expect(actionCard({ type: "open_tool", to: "/grammar", query: "تعبان" })).toMatchObject({ state: undefined });
  });

  it("builds the clip, save and scene cards", () => {
    const scene = { title: "في المقهى", setting: "a cafe", role: "the barista", goal: "اطلب قهوة" };
    const cards = actionCards([
      { type: "open_clip", id: CLIP, title: "Ordering coffee" },
      { type: "save_word", english: "a latte", arabic: "لاتيه" },
      { type: "start_scene", ...scene },
      { type: "start_review" },
    ]);

    expect(cards).toMatchObject([
      { kind: "open", to: `/discover/${CLIP}`, detail: "Ordering coffee" },
      { kind: "save", english: "a latte", arabic: "لاتيه" },
      { kind: "scene", scene },
      { kind: "review", to: "/review" },
    ]);
  });
});
