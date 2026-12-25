import { jsonRequest, loadFunction, type UpstreamCall } from "./harness.ts";
import { chatCompletion, json, type UpstreamHandler } from "./upstreams.ts";

/** What every learner-tools action's test needs: a signed-in learner, a model that answers with a tool call, and the calls made. */

export const USER = "00000000-0000-4000-8000-000000000001";

export const signedIn = (extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> => ({
  "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
  "/rest/v1/subscribers": () => json(null),
  "/rest/v1/user_roles": () => json(null),
  "/rest/v1/rpc/increment_usage_counter": () => json(1),
  "/rest/v1/interference_rules": () => json([]),
  "/rest/v1/llm_usage_logs": () => json({}, 201),
  "/rest/v1/feature_metrics": () => json({}, 201),
  ...extra,
});

/** Every gateway answers with this tool payload. */
export const modelSays = (payload: unknown): Record<string, UpstreamHandler> => ({
  "ai.gateway.lovable.dev": () => chatCompletion("", payload),
  "openrouter.ai": () => chatCompletion("", payload),
});

export interface ToolCallResult {
  status: number;
  body: Record<string, unknown>;
  calls: UpstreamCall[];
  /** Calls to a URL containing `match`, with this method. */
  sent: (match: string, method?: string) => UpstreamCall[];
}

export async function callTool(body: unknown, routes: Record<string, UpstreamHandler>): Promise<ToolCallResult> {
  const fn = await loadFunction("learner-tools", { upstreams: signedIn(routes) });
  try {
    const response = await fn.handler(jsonRequest("learner-tools", body));
    const calls = [...fn.calls];
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
      calls,
      sent: (match, method) => calls.filter((c) => c.url.includes(match) && (!method || c.method === method)),
    };
  } finally {
    fn.restore();
  }
}

/** Calls to a model, whichever gateway took them. */
export const modelCalls = (result: ToolCallResult) =>
  result.calls.filter((c) => /ai\.gateway\.lovable\.dev|openrouter\.ai/.test(c.url));
