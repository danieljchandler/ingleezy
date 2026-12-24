import { describe, expect, it } from "vitest";
import { ROUTES } from "@/test/support/routes/manifest";
import { FOUNDATION, SKILLS } from "@/lib/surfaces";
import { foldForSearch, searchTools, TOOL_INDEX } from "./toolIndex";

/** Learner routes that are deliberately not tools, each with the reason. */
const NOT_A_TOOL: Record<string, string> = {
  "/": "the clips feed, the front door",
  "/library": "the chooser the index sits beside",
  "/me": "the page that hosts the index",
  "/auth": "sign-in",
  "/reset-password": "arrived at from an email link",
  "/onboarding": "entered once, after sign-up",
  "/terms": "legal page",
  "/privacy": "legal page",
  "/curriculum": "no English curriculum yet: learners are redirected to /library",
  "/today/story": "opened from Today, built from data",
  "/review/my-words": "a deck of My Words, opened from there",
  "/review/my-phrases": "a deck of My Words, opened from there",
  "/set-phrases/practice": "a mode of Set Phrases",
  "/set-phrases/review": "a mode of Set Phrases",
  "/transcribe": "D3: hidden until an English transcription pipeline exists",
  "/my-transcriptions": "D3: hidden alongside /transcribe",
  "/native-feedback": "D3: hidden until English native reviewers exist",
};

const learnerRoutes = ROUTES.filter(
  (r) =>
    r.gate !== "admin" &&
    r.gate !== "admin-or-reviewer" &&
    !r.path.startsWith("/admin") &&
    r.path !== "*" &&
    !r.redirectsTo &&
    // A detail page is opened from its list, which is the tool.
    !r.path.includes(":"),
);

describe("TOOL_INDEX", () => {
  it("lists every learner tool in the route manifest exactly once", () => {
    const listed = TOOL_INDEX.map((t) => t.to);
    const missing = learnerRoutes.map((r) => r.path).filter((p) => !(p in NOT_A_TOOL) && !listed.includes(p));
    expect(missing, "learner routes with no entry in TOOL_INDEX and no reason in NOT_A_TOOL").toEqual([]);
    expect(listed.filter((p, i) => listed.indexOf(p) !== i), "listed twice").toEqual([]);
  });

  it("only points at routes that exist, and never at a non-tool", () => {
    const all = new Set(ROUTES.map((r) => r.path));
    expect(TOOL_INDEX.filter((t) => !all.has(t.to)).map((t) => t.to), "dead entries").toEqual([]);
    expect(TOOL_INDEX.filter((t) => t.to in NOT_A_TOOL).map((t) => t.to), "listed and excused").toEqual([]);
    expect(Object.keys(NOT_A_TOOL).filter((p) => !all.has(p)), "excused routes that are gone").toEqual([]);
  });

  it("asks for a sign-in exactly where the route does", () => {
    const gates = new Map(ROUTES.map((r) => [r.path, r.gate]));
    const wrong = TOOL_INDEX.filter((t) => (gates.get(t.to) === "auth") !== !!t.requires).map((t) => t.to);
    expect(wrong).toEqual([]);
  });

  it("covers every activity on the skill pages, with unique names", () => {
    const listed = new Set(TOOL_INDEX.map((t) => t.to));
    const activities = [...SKILLS, FOUNDATION].flatMap((s) => s.activities.map((a) => a.to));
    expect(activities.filter((to) => !listed.has(to))).toEqual([]);
    expect(new Set(TOOL_INDEX.map((t) => t.label)).size).toBe(TOOL_INDEX.length);
    expect(new Set(TOOL_INDEX.map((t) => t.en)).size).toBe(TOOL_INDEX.length);
  });
});

describe("searchTools", () => {
  const signedIn = { signedIn: true };

  it("finds a tool however its hamza and marks are typed, or by its English name", () => {
    expect(searchTools("اخطاوك", signedIn).map((t) => t.to)).toContain("/mistakes");
    expect(searchTools("اخطاؤك", signedIn).map((t) => t.to)).toContain("/mistakes");
    expect(searchTools("تحدث", signedIn).map((t) => t.to)).toContain("/pronunciation");
    expect(searchTools("Worksheet", signedIn).map((t) => t.to)).toEqual(["/print/worksheet"]);
  });

  it("hides what the learner cannot open", () => {
    expect(searchTools("", { signedIn: false }).some((t) => t.requires)).toBe(false);
    expect(searchTools("camera photo", signedIn)).toEqual([]);
    expect(searchTools("photo", { signedIn: true, admin: true }).map((t) => t.to)).toEqual(["/camera"]);
  });

  it("sorts by the name on screen in each language", () => {
    const english = searchTools("", signedIn, { english: true }).map((t) => t.en);
    expect(english).toEqual([...english].sort((a, b) => a.localeCompare(b, "en")));
    const arabic = searchTools("", signedIn).map((t) => foldForSearch(t.label));
    expect(arabic).toEqual([...arabic].sort((a, b) => a.localeCompare(b, "ar")));
  });
});
