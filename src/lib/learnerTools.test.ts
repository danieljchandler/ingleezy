import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { callLearnerTool, LearnerToolError } from "./learnerTools";

const httpError = (status: number, body: unknown) => ({
  data: null,
  error: Object.assign(new Error("non-2xx"), { context: new Response(JSON.stringify(body), { status }) }),
});

beforeEach(() => {
  invoke.mockReset();
  toastError.mockReset();
});

describe("callLearnerTool", () => {
  it("sends the action with the tool's own fields and hands back the answer", async () => {
    invoke.mockResolvedValue({ data: { prompts: ["a"] }, error: null });
    await expect(callLearnerTool("monologue_prompts", { dialect: "Gulf" })).resolves.toEqual({ prompts: ["a"] });
    expect(invoke).toHaveBeenCalledWith("learner-tools", { body: { dialect: "Gulf", action: "monologue_prompts" } });
  });

  it("carries the tool's own message, so the page can show it", async () => {
    invoke.mockResolvedValue(httpError(400, { error: "too_short", message: "تكلّم أكثر قليلاً." }));
    const error = await callLearnerTool("score_monologue", {}).catch((e) => e);
    expect(error).toBeInstanceOf(LearnerToolError);
    expect(error).toMatchObject({ code: "too_short", message: "تكلّم أكثر قليلاً." });
  });

  it("falls back to a plain message when the failure says nothing", async () => {
    invoke.mockResolvedValue({ data: null, error: new Error("Failed to fetch") });
    await expect(callLearnerTool("chunk_coach", {})).rejects.toMatchObject({ code: "tool_failed", message: expect.stringContaining("الإنترنت") });
  });

  it("does not blame the learner's connection when the server answered that it failed", async () => {
    invoke.mockResolvedValue(httpError(502, { error: "tool_failed" }));
    await expect(callLearnerTool("mnemonic_image", {})).rejects.toMatchObject({ message: "المشكلة عندنا. حاول مرة أخرى بعد قليل." });
  });

  it("raises the upgrade toast at the daily limit", async () => {
    invoke.mockResolvedValue(httpError(429, { error: "daily_limit_reached", limit: 5 }));
    await expect(callLearnerTool("chunk_coach", {})).rejects.toMatchObject({ code: "daily_limit_reached" });
    await vi.waitFor(() => expect(toastError).toHaveBeenCalled());
  });
});
