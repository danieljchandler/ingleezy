import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every top-level route renders inside its own named <ErrorBoundary>.
 *
 * A page that throws while rendering should take down that page, with a
 * recovery screen and an error log that says which route it was, not the
 * whole app. The name is what makes the log readable. Redirects render
 * nothing of their own and are exempt; nested admin routes share the
 * AdminRoute boundary on their layout.
 */
const APP = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");

/** Each `<Route path="/..." element={...} />` at the top level, with its element text. */
function topLevelRoutes(): { path: string; element: string }[] {
  const out: { path: string; element: string }[] = [];
  const re = /<Route path="(\/[^"]*|\*)" element=\{([\s\S]*?)\}\s*\/?>/g;
  for (const m of APP.matchAll(re)) out.push({ path: m[1], element: m[2] });
  return out;
}

describe("route error boundaries", () => {
  const routes = topLevelRoutes();

  it("finds the routes it is checking", () => {
    // Guards the regex: if App.tsx is reshaped and nothing matches, every
    // assertion below would pass vacuously.
    expect(routes.length).toBeGreaterThan(50);
  });

  it("wraps every non-redirect route in a named boundary", () => {
    const unnamed = routes
      .filter((r) => !r.element.includes("<Navigate"))
      .filter((r) => !/^\s*<ErrorBoundary name="[A-Za-z]+Route">/.test(r.element))
      .map((r) => r.path);
    expect(unnamed).toEqual([]);
  });

  it("gives each boundary a distinct name, so a logged crash points at one route", () => {
    const names = [...APP.matchAll(/<ErrorBoundary name="([A-Za-z]+)">/g)].map((m) => m[1]);
    const dupes = names.filter((n, i) => names.indexOf(n) !== i);
    expect(dupes).toEqual([]);
  });
});
