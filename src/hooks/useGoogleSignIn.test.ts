import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGoogleSignIn } from "./useGoogleSignIn";

const open = (fetched: () => Promise<Response>) => {
  const fetchMock = vi.fn(fetched);
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  return { fetchMock, client, ...renderHook(() => useGoogleSignIn(), { wrapper }) };
};
const settings = (google: unknown) => async () => new Response(JSON.stringify({ external: { google } }));
afterEach(() => vi.unstubAllGlobals());

describe("useGoogleSignIn", () => {
  it("is on when the project has Google turned on", async () => {
    const { result } = open(settings(true));
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it.each([
    ["it is off", settings(false)],
    ["the settings do not load", async () => { throw new TypeError("Failed to fetch"); }],
  ])("stays off when %s", async (_why, fetched) => {
    const { result, client } = open(fetched);
    await waitFor(() => expect(client.getQueryState(["auth-providers"])?.status).toBe("success"));
    expect(result.current).toBe(false);
  });
});
