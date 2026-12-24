import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  describeInvokeFailure,
  GENERIC_INVOKE_FAILURE,
  OFFLINE_INVOKE_FAILURE,
  SIGN_IN_MESSAGE,
} from "./invokeError";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

/** What supabase-js raises: a useless message, the truth in `context`. */
const failed = (status: number, body: unknown) => ({
  name: "FunctionsHttpError",
  message: "Edge Function returned a non-2xx status code",
  context: new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
});

beforeEach(() => toastError.mockClear());

describe("describeInvokeFailure", () => {
  it("shows the upgrade toast for the daily cap and tells the caller to stand down", async () => {
    const failure = await describeInvokeFailure(failed(429, { error: "daily_limit_reached", limit: 10 }));
    expect(failure.capped).toBe(true);
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledOnce());
  });

  it("does not sell a plan for a vendor's rate limit", async () => {
    const failure = await describeInvokeFailure(failed(429, { error: "upstream_rate_limited" }), null, "تعذّر.");
    expect(failure).toEqual({ capped: false, message: "تعذّر.", code: "upstream_rate_limited" });
    await new Promise((done) => setTimeout(done, 0));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("asks for a sign-in on 401", async () => {
    expect((await describeInvokeFailure(failed(401, { error: "auth_required" }))).message).toBe(SIGN_IN_MESSAGE);
  });

  it("passes on what the function wrote for the learner", async () => {
    const failure = await describeInvokeFailure(failed(400, { error: "too_short", message: "سجّل ثانية على الأقل." }));
    expect(failure).toEqual({ capped: false, message: "سجّل ثانية على الأقل.", code: "too_short" });
  });

  it.each([
    [500, { error: 'openrouter 401: {"error":{"code":401}}' }],
    [502, { message: "column user_vocabulary.x does not exist" }],
    [502, "<html>Bad gateway</html>"],
  ])("never shows internals from a %i", async (status, body) => {
    expect((await describeInvokeFailure(failed(status, body))).message).toBe(GENERIC_INVOKE_FAILURE);
  });

  it("names a dropped connection", async () => {
    const unsent = { name: "FunctionsFetchError", message: "Failed to send a request to the Edge Function", context: {} };
    expect((await describeInvokeFailure(unsent)).message).toBe(OFFLINE_INVOKE_FAILURE);
    expect((await describeInvokeFailure(new TypeError("Failed to fetch"))).message).toBe(OFFLINE_INVOKE_FAILURE);
  });

  it("uses the caller's words when there is no error to read", async () => {
    expect((await describeInvokeFailure(null, null, "تعذّر الحذف.")).message).toBe("تعذّر الحذف.");
  });
});
