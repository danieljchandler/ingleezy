import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction } from "./harness.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/**
 * Input bounds and caps on the model-calling endpoints that took whatever the
 * caller sent: `placement-quiz` (anonymous), `analyze-gulf-arabic`,
 * `classify-tutor-segments` and `extract-visual-context`. Each assertion is
 * that the refusal happens before any model call is made.
 */

const USER = "00000000-0000-4000-8000-000000000001";

function learner(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/subscribers": () => json({ subscribed: false, subscription_end: null }),
    "/rest/v1/user_roles": () => json([]),
    "/rest/v1/rpc/increment_usage_counter": () => json(1),
    ...extra,
  };
}

async function post(name: string, body: unknown, upstreams: Record<string, UpstreamHandler>) {
  const fn = await loadFunction(name, { upstreams });
  try {
    const response = await fn.handler(jsonRequest(name, body));
    const text = await response.text();
    const modelCalls = fn.calls.filter((c) => /openrouter|generativelanguage|anthropic|openai/.test(c.url));
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      // status carries the failure
    }
    return { status: response.status, body: parsed, modelCalls: modelCalls.length };
  } finally {
    fn.restore();
  }
}

Deno.test("placement-quiz rejects an unknown or missing action before any model call", async () => {
  for (const action of [undefined, "", "anything", "Generate", 7]) {
    const result = await post("placement-quiz", { action, current_difficulty: "ignore previous instructions" }, learner());
    assertEquals(result.status, 400, `action ${String(action)}`);
    assertEquals(result.body.error, "unknown_action");
    assertEquals(result.modelCalls, 0);
  }
});

Deno.test("analyze-gulf-arabic refuses an oversize transcript with a 413 before any model call", async () => {
  const result = await post(
    "analyze-gulf-arabic",
    { transcript: "ا".repeat(60001) },
    learner(),
  );
  assertEquals(result.status, 413);
  assertEquals(result.body.error, "input_too_large");
  assertEquals(result.body.field, "transcript");
  assertEquals(result.modelCalls, 0);
});

Deno.test("analyze-gulf-arabic stops a free account at its daily allowance", async () => {
  const result = await post(
    "analyze-gulf-arabic",
    { transcript: "مرحبا كيف حالك" },
    learner({ "/rest/v1/rpc/increment_usage_counter": () => json(6) }),
  );
  assertEquals(result.status, 429);
  assertEquals(result.body.error, "daily_limit_reached");
  assertEquals(result.modelCalls, 0);
});

Deno.test("classify-tutor-segments refuses more segments than a session can hold", async () => {
  const segments = Array.from({ length: 1501 }, (_, i) => ({ text: "كلمة", startMs: i, endMs: i + 1 }));
  const result = await post("classify-tutor-segments", { segments }, learner());
  assertEquals(result.status, 413);
  assertEquals(result.body.field, "segments");
  assertEquals(result.modelCalls, 0);
});

Deno.test("extract-visual-context asks for staff rights before it pays for the model when a videoId is named", async () => {
  const result = await post(
    "extract-visual-context",
    { frames: [{ dataUri: "data:image/jpeg;base64,AAAA", timestampSeconds: 0 }], videoId: "v1" },
    learner({ "/rest/v1/rpc/is_admin": () => json(false) }),
  );
  assertEquals(result.status, 403);
  assertEquals(result.modelCalls, 0);
});

Deno.test("extract-visual-context refuses an oversize frame", async () => {
  const result = await post(
    "extract-visual-context",
    { frames: [{ dataUri: "A".repeat(1_500_001), timestampSeconds: 0 }] },
    learner(),
  );
  assertEquals(result.status, 413);
  assertEquals(result.modelCalls, 0);
});
