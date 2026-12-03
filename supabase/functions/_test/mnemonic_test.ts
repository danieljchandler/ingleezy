import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction, NO_AI_GATEWAY } from "./harness.ts";
import { chatCompletion, json, type UpstreamHandler } from "./upstreams.ts";

/**
 * `generate-mnemonic` — produces a short sound-alike memory hook in the
 * learner's Arabic dialect to anchor an English word or phrase.
 */

interface CallResult {
  status: number;
  body: Record<string, unknown>;
  calls: string[];
  bodies: Array<string | null>;
}

async function call(
  body: unknown,
  upstreams: Record<string, UpstreamHandler> = {
    "ai.gateway.lovable.dev": () => chatCompletion("تخيل قطة تقرأ كتاب وتقول بوك!"),
  },
  env?: Record<string, string | undefined>,
): Promise<CallResult> {
  const fn = await loadFunction("generate-mnemonic", { upstreams, env });
  try {
    const response = await fn.handler(jsonRequest("generate-mnemonic", body));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // Status assertion carries non-JSON failures.
    }
    return {
      status: response.status,
      body: parsed,
      calls: fn.calls.map((c) => c.url),
      bodies: fn.calls.map((c) => c.body),
    };
  } finally {
    fn.restore();
  }
}

function gatewayPrompts(res: CallResult): { system: string; user: string } {
  const i = res.calls.findIndex((u) => u.includes("ai.gateway"));
  const sent = JSON.parse(res.bodies[i] ?? "{}") as {
    messages?: Array<{ role: string; content: string }>;
  };
  return {
    system: sent.messages?.find((m) => m.role === "system")?.content ?? "",
    user: sent.messages?.find((m) => m.role === "user")?.content ?? "",
  };
}

Deno.test("generate-mnemonic targets an Arabic speaker learning an English word in their dialect", async () => {
  for (const dialect of ["Gulf", "Egyptian", "Yemeni"] as const) {
    const res = await call({
      arabic: "كتاب",
      english: "book",
      transliteration: "buk",
      dialect,
      kind: "word",
    });

    assertEquals(res.status, 200);
    const { system, user } = gatewayPrompts(res);

    assertStringIncludes(system, "Arabic speaker");
    assertStringIncludes(system, "English word");
    assertStringIncludes(system, `${dialect} Arabic`);
    assertStringIncludes(system, "Anchor on the SOUND of the English word");

    assertStringIncludes(user, "English word: book");
    assertStringIncludes(user, `Arabic meaning (${dialect}): كتاب`);
    assertStringIncludes(user, "Pronounced roughly: buk");

    const combined = `${system}\n${user}`.toLowerCase();
    assert(!combined.includes("arabic word"));
    assert(!combined.includes("tashkeel"));
  }
});

Deno.test("generate-mnemonic supports phrases without mentioning Arabic word or tashkeel", async () => {
  const res = await call({
    arabic: "أمر متروك لك",
    english: "up to you",
    dialect: "Egyptian",
    kind: "phrase",
  });

  assertEquals(res.status, 200);
  const { system, user } = gatewayPrompts(res);

  assertStringIncludes(system, "English phrase");
  assertStringIncludes(user, "English phrase: up to you");
  assert(!(user.includes("Pronounced roughly")));

  const combined = `${system}\n${user}`.toLowerCase();
  assert(!combined.includes("arabic word"));
  assert(!combined.includes("tashkeel"));
});

Deno.test("generate-mnemonic keeps the { mnemonic } response contract and trims output", async () => {
  const res = await call(
    { arabic: "كتاب", english: "book" },
    { "ai.gateway.lovable.dev": () => chatCompletion("  تخيل كتاب يطير.  ") },
  );

  assertEquals(res.status, 200);
  assertEquals(res.body.mnemonic, "تخيل كتاب يطير.");
});

Deno.test("generate-mnemonic validates required fields and missing keys", async () => {
  for (const body of [{ english: "book" }, { arabic: "كتاب" }, {}]) {
    const res = await call(body);
    assertEquals(res.status, 400);
    assertEquals(res.calls.length, 0);
  }

  const noKey = await call({ arabic: "كتاب", english: "book" }, undefined, NO_AI_GATEWAY);
  assertEquals(noKey.status, 500);
  assertEquals(noKey.calls.length, 0);
});
