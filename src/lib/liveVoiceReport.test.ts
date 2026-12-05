import { afterEach, describe, expect, it, vi } from "vitest";
import { postVoiceUsageReport } from "./liveVoiceReport";

/** The settle report a finished voice call posts: keepalive, never throws. */

afterEach(() => {
  vi.unstubAllGlobals();
});

const ARGS = { token: "jwt", mode: "practice" as const, seconds: 42, engine: "gemini", reservationId: "res-1" };

describe("postVoiceUsageReport", () => {
  it("posts a keepalive report naming the engine and the hold, and returns the fresh balance", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, voice_remaining_seconds: 600 })));
    vi.stubGlobal("fetch", fetchMock);

    expect(await postVoiceUsageReport(ARGS)).toBe(600);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/functions\/v1\/realtime-session-token$/);
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(String(init.body))).toEqual({
      action: "report",
      mode: "practice",
      seconds: 42,
      engine: "gemini",
      reservation_id: "res-1",
    });
  });

  it("leaves reservation_id out when there was no hold", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal("fetch", fetchMock);

    expect(await postVoiceUsageReport({ ...ARGS, reservationId: null })).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("reservation_id");
  });

  it("answers null, never throws, on a failed request or a network error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    expect(await postVoiceUsageReport(ARGS)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await postVoiceUsageReport(ARGS)).toBeNull();
  });
});
