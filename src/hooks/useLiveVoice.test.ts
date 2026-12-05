import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveStatus } from "@/hooks/useOpenAIRealtime";

/**
 * useLiveVoice picks the client, not the call: both clients are stubbed. What
 * matters is that the server's default decides when nobody picked, and that
 * the engine is latched at start so a mid-call change cannot strand the call.
 */

function fakeClient(name: string) {
  return {
    name,
    status: "idle" as LiveStatus,
    error: null as string | null,
    turns: [],
    muted: false,
    remainingSeconds: null,
    setMuted: vi.fn(),
    start: vi.fn(async () => {}),
    stop: vi.fn(),
  };
}

const clients = vi.hoisted(() => ({ realtime: null as unknown, gemini: null as unknown }));

vi.mock("@/hooks/useOpenAIRealtime", () => ({ useOpenAIRealtime: () => clients.realtime }));
vi.mock("@/hooks/useGeminiLive", () => ({ useGeminiLive: () => clients.gemini }));

import { fetchDefaultVoiceEngine, resetDefaultVoiceEngineForTests, useLiveVoice } from "./useLiveVoice";

let serverDefault: unknown = "realtime";
const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
  expect(JSON.parse(String(init?.body))).toEqual({ action: "engine" });
  return new Response(JSON.stringify({ engine: serverDefault }), { status: 200 });
});

let realtime: ReturnType<typeof fakeClient>;
let gemini: ReturnType<typeof fakeClient>;

beforeEach(() => {
  realtime = fakeClient("realtime");
  gemini = fakeClient("gemini");
  clients.realtime = realtime;
  clients.gemini = gemini;
  serverDefault = "realtime";
  resetDefaultVoiceEngineForTests();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const ARGS = { dialect: "Gulf", difficulty: "beginner" };

describe("useLiveVoice", () => {
  it("uses the server's default engine when nobody picked one", async () => {
    const { result } = renderHook(() => useLiveVoice());
    await waitFor(() => expect(result.current.engine).toBe("realtime"));
    await act(async () => { await result.current.start(ARGS); });
    expect(realtime.start).toHaveBeenCalledWith(ARGS);
    expect(gemini.start).not.toHaveBeenCalled();
  });

  it("waits for the server's answer when started before it lands", async () => {
    serverDefault = "realtime";
    const { result } = renderHook(() => useLiveVoice());
    // Start straight away, as the auto-starting practice panel does.
    await act(async () => { await result.current.start(ARGS); });
    expect(realtime.start).toHaveBeenCalledTimes(1);
    expect(gemini.start).not.toHaveBeenCalled();
  });

  it("falls back to Gemini when the server cannot be asked", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await fetchDefaultVoiceEngine()).toBe("gemini");
  });

  it("follows an explicit pick over the default", async () => {
    const { result } = renderHook(() => useLiveVoice({ engine: "gemini" }));
    await act(async () => { await result.current.start(ARGS); });
    expect(gemini.start).toHaveBeenCalledTimes(1);
    expect(realtime.start).not.toHaveBeenCalled();
  });

  it("keeps the call's controls on the engine it started on when the pick changes mid-call", async () => {
    const { result, rerender } = renderHook(
      ({ engine }: { engine?: "gemini" | "realtime" }) => useLiveVoice({ engine }),
      { initialProps: { engine: "gemini" } as { engine?: "gemini" | "realtime" } },
    );
    await act(async () => { await result.current.start(ARGS); });
    gemini.status = "live";
    rerender({ engine: "realtime" });

    expect(result.current.engine).toBe("gemini");
    expect(result.current.status).toBe("live");
    act(() => result.current.stop());
    expect(gemini.stop).toHaveBeenCalled();
  });
});
