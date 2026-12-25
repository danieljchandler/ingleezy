/**
 * learner-tools: one door for the small AI tools.
 *
 * POST { action, dialect, ...the tool's own fields }
 *
 * The project's plan allows a fixed number of edge functions, and most of them
 * are taken, so a new short model call is an action here rather than a function
 * of its own. The door does what every one of them would repeat: CORS, the
 * daily cap (each action has its own counter), the dialect, and turning a
 * thrown ToolError into an answer the page can show.
 */
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceDailyCap } from "../_shared/usageCap.ts";
import { requireRole } from "../_shared/requireRole.ts";
import type { Dialect } from "../_shared/dialectHelpers.ts";
import { type LearnerTool, ToolError } from "./types.ts";
import { cameraWords } from "./tools/cameraWords.ts";
import { chunkCoach } from "./tools/chunkCoach.ts";
import { extractErrors } from "./tools/extractErrors.ts";
import { mistakeDrill, recordMistakeDrill } from "./tools/mistakeDrill.ts";
import { mnemonicImage } from "./tools/mnemonicImage.ts";
import { monologuePrompts, scoreMonologue } from "./tools/monologue.ts";

const TOOLS: Record<string, LearnerTool> = {
  camera_words: cameraWords,
  chunk_coach: chunkCoach,
  extract_errors: extractErrors,
  mistake_drill: mistakeDrill,
  mnemonic_image: mnemonicImage,
  monologue_prompts: monologuePrompts,
  record_mistake_drill: recordMistakeDrill,
  score_monologue: scoreMonologue,
};

const KNOWN_DIALECTS = new Set(["Gulf", "Egyptian", "Yemeni"]);

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const parsed = await req.json().catch(() => null);
  const body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const action = typeof body.action === "string" ? body.action : "";
  const tool = Object.hasOwn(TOOLS, action) ? TOOLS[action] : undefined;
  if (!tool) return respond({ error: "unknown_action" }, 400);

  if (tool.adminOnly) {
    const gate = await requireRole(req, ["admin"], cors);
    if (gate.denied) return gate.response;
  }

  const cap = await enforceDailyCap(req, tool.cap.feature, tool.cap.free, cors, {
    standard: tool.cap.standard,
    allin: tool.cap.allin,
  });
  if (cap.limited) return cap.response;

  const dialect = (KNOWN_DIALECTS.has(String(body.dialect)) ? body.dialect : "Gulf") as Dialect;
  const cefr = typeof body.cefr === "string" ? body.cefr.slice(0, 4) : undefined;

  try {
    return respond(await tool.run({ userId: cap.userId, dialect, cefr, body, req }));
  } catch (err) {
    if (err instanceof ToolError) return respond({ error: err.code, message: err.message }, err.status);
    console.error(`learner-tools ${action} error:`, err instanceof Error ? err.message : String(err));
    return respond({ error: "tool_failed" }, 502);
  }
});
