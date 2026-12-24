import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ROUTES } from "./support/routes/manifest";
import { hintKeyForPath } from "@/lib/pageAiContext";
import { PAGE_HINTS } from "@/lib/pageHints";

/**
 * Every learner route has a way in that does not involve typing a URL.
 *
 * This exists because of a bug nothing else could have caught. Replacing three
 * hub screens with the dock deleted the only links to six working features —
 * the daily dashboard, the conversation simulator, grammar drills, the daily
 * challenge, your mistakes and native feedback. All six kept their routes,
 * their pages, their hooks and their tests. Every one of those tests kept
 * passing, because a test navigates by URL and never asks how a person would
 * have got there.
 *
 * So the failure mode is a feature that still works perfectly and that nobody
 * can reach. It costs nothing to run and is invisible in review, which is
 * exactly the profile of a check worth automating.
 *
 * The allow-list below is the interesting part: a route on it is a claim that
 * this route is *meant* to be reached some other way, and the reason has to be
 * written down.
 */

/** Routes deliberately without an in-app link, and why. */
const NO_LINK_NEEDED: Record<string, string> = {
  "/": "the front door — nothing links to it because everything starts there",
  "/index": "a redirect kept for old bookmarks: Today moved to /today",
  "/feed": "a redirect kept for old bookmarks: the feed is the front door now",
  "/learn-hub": "a redirect kept for old bookmarks",
  "/practice": "a redirect kept for old bookmarks",
  "/choose": "a redirect kept for old bookmarks: the chooser became the library",
  "/talk": "a redirect kept for old bookmarks: Talk became the Speak skill page",
  "/auth": "reached by the guard on every protected route, not by a link",
  "/onboarding": "entered once, straight after sign-up",
  "/reset-password": "arrived at from a link in an email",
  "/quiz/:lessonId": "opened from inside a lesson, which builds the path from data",
  "/today/story": "opened from the Today plan, which builds the path from data",
  "/curriculum": "D4: no English curriculum exists yet — non-admin learners redirect to /library",
  "/transcribe": "D3: hidden from learner navigation until an English ASR pipeline exists; direct route kept",
  "/my-transcriptions": "D3: hidden from learner navigation alongside /transcribe; direct route kept",
  "/native-feedback": "D3: hidden from learner navigation until English native reviewers exist; direct route kept",
};

// Resolved from the working directory rather than import.meta.url: under the
// jsdom environment this file is served to the test as an http URL, so
// fileURLToPath on it throws. Vitest always runs from the repo root.
const SRC = resolve(process.cwd(), "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
  }
  return out;
}

/** Every internal path the app links to or navigates to, from anywhere. */
function linkedPaths(): Set<string> {
  const found = new Set<string>();
  const patterns = [
    /\bto="(\/[^"]*)"/g,
    /\bto:\s*"(\/[^"]*)"/g,
    /navigate\("(\/[^"]*)"/g,
    /navigate\(`(\/[^`$]*)/g,
    /\bhref="(\/[^"]*)"/g,
    /\bto=\{`(\/[^`$]*)/g,
  ];
  for (const file of walk(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const pattern of patterns) {
      for (const [, path] of text.matchAll(pattern)) found.add(path);
    }
  }
  return found;
}

/** "/stories/:id" is reachable if anything links to "/stories/..." at all. */
function isReachable(routePath: string, linked: Set<string>): boolean {
  const base = routePath.replace(/\/:[^/]+/g, "");
  if (linked.has(routePath) || linked.has(base)) return true;
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return [...linked].some((l) => l.startsWith(prefix));
}

describe("route reachability", () => {
  const learnerRoutes = ROUTES.filter(
    (r) =>
      r.gate !== "admin" &&
      r.gate !== "admin-or-reviewer" &&
      !r.path.startsWith("/admin") &&
      // The catch-all is not an address; it is what happens to the addresses
      // that do not exist.
      r.path !== "*",
  );

  it("gives every learner route a way in from the app itself", () => {
    const linked = linkedPaths();
    const orphaned = learnerRoutes
      .map((r) => r.path)
      .filter((path) => !(path in NO_LINK_NEEDED) && !isReachable(path, linked));

    expect(
      orphaned,
      `No link anywhere in src/ reaches ${orphaned.join(", ")}. Either link it from a ` +
        `surface a learner can find, or add it to NO_LINK_NEEDED with the reason it is ` +
        `reached another way.`,
    ).toEqual([]);
  });

  it("gives the fewer-doors pages and every address they absorbed a way in and a page hint", () => {
    // Step 8 folded ten addresses into three pages. Each old address renders
    // its page with a tab on; the new pages need their own door, and the Ask
    // AI assistant needs something to say about every one of them.
    const linked = linkedPaths();
    const doors = [
      "/ask", "/how-do-i-say", "/translate", "/culture-guide", "/translate/saved",
      "/play", "/vocab-games", "/battles", "/daily-challenge",
      "/progress", "/profile", "/analytics", "/mistakes",
    ];
    for (const path of doors) {
      expect(ROUTES.some((r) => r.path === path), `${path} is not a route`).toBe(true);
      expect(isReachable(path, linked), `nothing links to ${path}`).toBe(true);
      const key = hintKeyForPath(path);
      expect(key && PAGE_HINTS[key], `${path} has no page hint`).toBeTruthy();
    }
  });

  it("gives the tutor sessions a way in and a page hint", () => {
    // Step 9: the debrief is reached from the card under a clip, the recap
    // from the strip and the Today plan.
    const linked = linkedPaths();
    for (const path of ["/debrief/:videoId", "/recap"]) {
      expect(ROUTES.some((r) => r.path === path), `${path} is not a route`).toBe(true);
      expect(isReachable(path, linked), `nothing links to ${path}`).toBe(true);
      const key = hintKeyForPath(path.replace(":videoId", "v1"));
      expect(key && PAGE_HINTS[key], `${path} has no page hint`).toBeTruthy();
    }
  });

  it("keeps the allow-list from outliving the routes it excuses", () => {
    // An entry left behind after its route is deleted quietly excuses a path
    // that no longer exists, and the next route to take that path inherits the
    // excuse without anyone deciding to give it one.
    const paths = new Set(ROUTES.map((r) => r.path));
    const stale = Object.keys(NO_LINK_NEEDED).filter((p) => !paths.has(p));

    expect(stale, `NO_LINK_NEEDED names routes that no longer exist: ${stale.join(", ")}`)
      .toEqual([]);
  });
});
