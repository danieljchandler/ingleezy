/** What the two speaking tools' tests share: a signed-in caller, a recogniser and a model. */
import { jsonRequest, loadFunction } from "./harness.ts";
import { chatCompletion, json, type UpstreamHandler } from "./upstreams.ts";

const USER = "00000000-0000-4000-8000-000000000001";
export const AUDIO = btoa("fixture-audio-bytes");

type Routes = Record<string, UpstreamHandler>;

/** Deepgram's answer: words spaced evenly, with a silence before any word written as "|word". */
export function hears(text: string, silence = 2): UpstreamHandler {
  let clock = 0;
  const words = text.split(" ").filter(Boolean).map((raw) => {
    if (raw.startsWith("|")) clock += silence;
    const word = raw.replace("|", "");
    const start = clock;
    clock += 0.4;
    return { word: word.toLowerCase(), punctuated_word: word, start, end: clock };
  });
  return () =>
    json({ results: { channels: [{ alternatives: [{ transcript: text.replaceAll("|", ""), words }] }] } });
}

export const answers = (payload: unknown): Routes => ({
  "ai.gateway.lovable.dev": () => chatCompletion("", payload),
  "openrouter.ai": () => chatCompletion("", payload),
});

export const modelDown: Routes = {
  "ai.gateway.lovable.dev": () => json({ error: "down" }, 500),
  "openrouter.ai": () => json({ error: "down" }, 500),
};

export async function tool(body: Record<string, unknown>, extra: Routes, env?: Record<string, string | undefined>) {
  const fn = await loadFunction("learner-tools", {
    env,
    upstreams: {
      "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
      "/rest/v1/subscribers": () => json(null),
      "/rest/v1/user_roles": () => json(null),
      "/rest/v1/rpc/increment_usage_counter": () => json(1),
      "/rest/v1/feature_metrics": () => json({}, 201),
      "/rest/v1/dialect_prompts": () => json([]),
      "/rest/v1/dialect_rules": () => json([]),
      "/rest/v1/llm_usage_logs": () => json({}, 201),
      "/rest/v1/msa_violations": () => json({}, 201),
      "/rest/v1/user_vocabulary": () => json([]),
      "/rest/v1/word_reviews": () => json([]),
      "/rest/v1/profiles": () => json([]),
      "/rest/v1/learner_errors": () => json([]),
      "/rest/v1/user_concept_mastery": () => json([]),
      "/rest/v1/monologue_attempts": () => json({ id: "attempt-1" }, 201),
      ...extra,
    },
  });
  try {
    const response = await fn.handler(jsonRequest("learner-tools", { dialect: "Gulf", ...body }, {}));
    const parsed = (await response.json()) as Record<string, unknown>;
    // Usage logging is fire-and-forget; let it land before the routes go away.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const calls = fn.calls.map((c) => ({ url: c.url, method: c.method, body: c.body ?? "" }));
    return {
      status: response.status,
      body: parsed,
      calls,
      sent: (match: string, method = "POST") => calls.filter((c) => c.url.includes(match) && c.method === method),
      prompt: () => calls.find((c) => c.url.includes("gateway") || c.url.includes("openrouter"))?.body ?? "",
    };
  } finally {
    fn.restore();
  }
}
