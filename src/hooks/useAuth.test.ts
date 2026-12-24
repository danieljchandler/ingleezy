import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { SESSION_CHECK_MS, forgetStoredSession, hasStoredSession, useAuth } from "./useAuth";

type Listener = (event: string, session: Session | null) => void;
const auth = vi.hoisted(() => ({ getSession: vi.fn(), listener: null as unknown }));
const emit = (event: string, session: Session | null) => (auth.listener as Listener)(event, session);

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: auth.getSession,
      onAuthStateChange: (listener: Listener) => {
        auth.listener = listener;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));
vi.mock("@/lib/analytics", () => ({
  initAnalytics: () => Promise.resolve(),
  identify: vi.fn(),
  resetAnalytics: vi.fn(),
}));

const SESSION = { user: { id: "u1" } } as unknown as Session;
const TOKEN_KEY = "sb-e2e-auth-token";
const never = () => new Promise(() => {});

beforeEach(() => {
  localStorage.clear();
  auth.getSession.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useAuth", () => {
  it("settles signed in, and signed out", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    const signedIn = renderHook(() => useAuth());
    await waitFor(() => expect(signedIn.result.current.loading).toBe(false));
    expect(signedIn.result.current.isAuthenticated).toBe(true);

    auth.getSession.mockResolvedValue({ data: { session: null } });
    const signedOut = renderHook(() => useAuth());
    await waitFor(() => expect(signedOut.result.current.loading).toBe(false));
    expect(signedOut.result.current.isAuthenticated).toBe(false);
    expect(signedOut.result.current.stalled).toBe(false);
  });

  it("says so when the check never answers, and recovers when it does", async () => {
    vi.useFakeTimers();
    localStorage.setItem(TOKEN_KEY, "{}");
    auth.getSession.mockImplementation(never);
    const { result } = renderHook(() => useAuth());

    act(() => void vi.advanceTimersByTime(SESSION_CHECK_MS - 1));
    expect(result.current.stalled).toBe(false);
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toMatchObject({ stalled: true, loading: true, isAuthenticated: false });
    expect(hasStoredSession()).toBe(true);

    act(() => emit("TOKEN_REFRESHED", SESSION));
    expect(result.current).toMatchObject({ stalled: false, loading: false, isAuthenticated: true });
  });

  it("does not call a learner signed out because the server was out of reach", async () => {
    // supabase-js answers "no session" here and keeps the stored one.
    localStorage.setItem(TOKEN_KEY, "{}");
    auth.getSession.mockResolvedValue({ data: { session: null }, error: { name: "AuthRetryableFetchError" } });
    const { result } = renderHook(() => useAuth());
    act(() => emit("INITIAL_SESSION", null));

    await waitFor(() => expect(result.current.stalled).toBe(true));
    expect(result.current.loading).toBe(true);
  });

  it("is signed out once the server has refused the token", async () => {
    // A refused token is removed from storage before the event fires.
    auth.getSession.mockResolvedValue({ data: { session: null } });
    const { result } = renderHook(() => useAuth());
    act(() => emit("INITIAL_SESSION", null));
    expect(result.current).toMatchObject({ loading: false, stalled: false });
  });

  it("offers a way on when reading the session fails outright", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    auth.getSession.mockRejectedValue(new Error("lock"));
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.stalled).toBe(true));
    log.mockRestore();
  });

  it("forgets the sign-in, and only that", () => {
    localStorage.setItem(TOKEN_KEY, "{}");
    localStorage.setItem("ingleezy:interface-language", "en");
    forgetStoredSession();
    expect(hasStoredSession()).toBe(false);
    expect(localStorage.getItem("ingleezy:interface-language")).toBe("en");
  });
});
