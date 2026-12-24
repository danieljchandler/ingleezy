import { describe, expect, it } from "vitest";
import { callErrorText, NO_REPLY, aiFailure, invokeFailure } from "./aiFailure";
import { shortDay } from "./shortDay";

const invokeError = (status: number, body: string) => ({ context: new Response(body, { status }) });

describe("aiFailure", () => {
  it("tells our daily cap from a provider that is briefly busy", () => {
    expect(aiFailure(429, { error: "daily_limit_reached", limit: 20 })).toEqual({ kind: "cap", signIn: false });
    expect(aiFailure(429, { error: "daily_limit_reached", upgrade_url: "/auth" })).toEqual({ kind: "cap", signIn: true });
    expect(aiFailure(429, { error: "Rate limit exceeded" })).toMatchObject({ kind: "error" });
    expect(aiFailure(429)).toMatchObject({ kind: "error" });
  });

  it("never repeats the server's English to the learner", () => {
    expect(aiFailure(500, { error: "Guide unavailable" })).toEqual({ kind: "error", text: NO_REPLY });
  });
});

describe("invokeFailure", () => {
  it("reads the response supabase-js leaves on the error", async () => {
    expect(await invokeFailure(invokeError(429, '{"error":"daily_limit_reached"}'))).toMatchObject({ kind: "cap" });
    expect(await invokeFailure(invokeError(502, "<html>"))).toEqual({ kind: "error", text: NO_REPLY });
  });

  it("treats a request that got no response as one that can be tried again", async () => {
    expect(await invokeFailure(new Error("Failed to fetch"))).toEqual({ kind: "error", text: NO_REPLY });
    expect(await invokeFailure(null)).toEqual({ kind: "error", text: NO_REPLY });
  });
});

describe("callErrorText", () => {
  it("replaces the browser's own network error and keeps what our server said", () => {
    expect(callErrorText("Failed to fetch")).toMatch(/^تعذّر الاتصال/);
    expect(callErrorText("Load failed")).toMatch(/^تعذّر الاتصال/);
    expect(callErrorText("انتهت دقائقك اليوم.")).toBe("انتهت دقائقك اليوم.");
  });
});

describe("shortDay", () => {
  it("names the month in Arabic with Latin digits, and in English in English mode", () => {
    expect(shortDay("2026-12-24T12:00:00Z")).toBe("24 ديسمبر");
    localStorage.setItem("ingleezy:interface-language", "en");
    expect(shortDay("2026-12-24T12:00:00Z")).toContain("December");
    localStorage.removeItem("ingleezy:interface-language");
  });
});
