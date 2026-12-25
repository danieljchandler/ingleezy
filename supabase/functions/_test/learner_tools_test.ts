import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction, optionsRequest } from "./harness.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/**
 * `learner-tools`: the door itself. What each tool does behind it is tested in
 * its own learner_tools_*_test.ts; this pins what they all share: an unknown
 * action is refused before anything is spent, nobody gets in without an
 * account, and every action counts against its own daily allowance.
 */

const USER = "00000000-0000-4000-8000-000000000001";

const routes = (extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> => ({
  "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
  "/rest/v1/subscribers": () => json(null),
  "/rest/v1/user_roles": () => json(null),
  "/rest/v1/rpc/increment_usage_counter": () => json(1),
  "/rest/v1/feature_metrics": () => json({}, 201),
  ...extra,
});

async function call(body: unknown, opts: { jwt?: string | null; extra?: Record<string, UpstreamHandler> } = {}) {
  const fn = await loadFunction("learner-tools", { upstreams: routes(opts.extra) });
  try {
    const response = await fn.handler(jsonRequest("learner-tools", body, "jwt" in opts ? { jwt: opts.jwt } : {}));
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
      calls: fn.calls.map((c) => ({ url: c.url, body: c.body })),
    };
  } finally {
    fn.restore();
  }
}

Deno.test("learner-tools answers the preflight", async () => {
  const fn = await loadFunction("learner-tools", { upstreams: routes() });
  try {
    const response = await fn.handler(optionsRequest("learner-tools"));
    assertEquals(response.status, 200);
    assert(response.headers.get("access-control-allow-origin"));
  } finally {
    fn.restore();
  }
});

Deno.test("learner-tools refuses an unknown action before it asks who is calling", async () => {
  for (const action of ["nope", "constructor", undefined]) {
    const { status, body, calls } = await call({ action });
    assertEquals(status, 400);
    assertEquals(body.error, "unknown_action");
    assertEquals(calls.length, 0);
  }
});

Deno.test("learner-tools needs an account", async () => {
  const { status } = await call({ action: "chunk_coach" }, { jwt: null });
  assertEquals(status, 401);
});

Deno.test("learner-tools stops at the action's own daily allowance", async () => {
  const { status, body } = await call(
    { action: "chunk_coach" },
    { extra: { "/rest/v1/rpc/increment_usage_counter": () => json(9999) } },
  );
  assertEquals(status, 429);
  assertEquals(body.error, "daily_limit_reached");
});
