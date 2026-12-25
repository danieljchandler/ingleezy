import { describe, expect, it } from "vitest";
import { ACTIVITY_GROUP_LABELS, FOUNDATION, LEARNING_PATH, SKILLS, SKILL_BY_ID } from "./surfaces";
import { TASK_WORD } from "./taskWords";
import { ROUTES } from "@/test/support/routes/manifest";

const pages = [...SKILLS, FOUNDATION];
const labelOf = new Map(pages.map((p) => [p.label, p]));

describe("the Learn page's map", () => {
  it("keeps the four skills a closed set, with words and grammar beside them", () => {
    expect(SKILLS.map((s) => s.id)).toEqual(["listen", "read", "speak", "write"]);
    expect(SKILL_BY_ID.get("words")).toBe(FOUNDATION);
    expect(ROUTES.map((r) => r.path)).toContain(LEARNING_PATH.to);
  });

  it("only lists places that exist", () => {
    const routes = new Set(ROUTES.map((r) => r.path));
    for (const activity of pages.flatMap((p) => p.activities)) {
      expect(routes.has(activity.to), activity.to).toBe(true);
    }
  });

  it("never opens a skill on something a visitor cannot see", () => {
    // The first activity is the big block; if it needs an account the page
    // still needs another to lead with when signed out.
    for (const page of pages) expect(page.activities.some((a) => !a.requires), page.id).toBe(true);
  });

  it("names a real other home for every activity that claims one", () => {
    for (const page of pages) {
      for (const a of page.activities.filter((x) => x.alsoUnder)) {
        const other = labelOf.get(a.alsoUnder!);
        expect(other?.activities.some((x) => x.to === a.to), `${page.id}: ${a.to}`).toBe(true);
      }
    }
  });

  it("files every words-and-grammar activity under a subhead", () => {
    for (const a of FOUNDATION.activities) expect(a.group && ACTIVITY_GROUP_LABELS[a.group], a.to).toBeTruthy();
  });

  it("has an English name for every daily task", () => {
    expect(Object.values(TASK_WORD).every((word) => /^[A-Za-z -]+$/.test(word))).toBe(true);
  });
});
