import { describe, expect, it } from "vitest";
import { readFunctionError } from "./functionError";

const httpError = (body: string, status = 500) => ({
  message: "Edge Function returned a non-2xx status code",
  context: new Response(body, { status, headers: { "Content-Type": "application/json" } }),
});

describe("readFunctionError", () => {
  it("returns the function's own error field", async () => {
    const err = httpError(JSON.stringify({ error: "DEEPGRAM_API_KEY not configured" }));
    expect(await readFunctionError(err)).toBe("DEEPGRAM_API_KEY not configured");
  });

  it("falls back to the message field", async () => {
    const err = httpError(JSON.stringify({ message: "over quota" }), 429);
    expect(await readFunctionError(err)).toBe("over quota");
  });

  it("gives the status when the body is not JSON", async () => {
    expect(await readFunctionError(httpError("boom", 502))).toBe("The server returned 502.");
  });

  it("uses the plain message when there is no response", async () => {
    expect(await readFunctionError(new Error("Failed to fetch"))).toBe("Failed to fetch");
  });
});
