import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DialectProvider } from "@/contexts/DialectContext";
import { installSupabaseFetch } from "@/test/support/transports/vitest";
import { useAzureTTS } from "./useAzureTTS";

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  window.localStorage.clear();
  document.documentElement.removeAttribute("style");
  vi.clearAllMocks();
});

function renderTts(
  options: Parameters<typeof useAzureTTS>[0],
  activeDialect = "Gulf",
) {
  window.localStorage.setItem("ingleezy_dialect_module", activeDialect);
  const installed = installSupabaseFetch();
  // jsdom's AbortSignal fails Node undici's instanceof check inside
  // src/test/support/transports/vitest.ts's `new Request(...)`; strip only
  // `signal` before forwarding to the real in-memory backend.
  const backendFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      backendFetch(input, init ? { ...init, signal: undefined } : undefined),
    ),
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(DialectProvider, null, children),
    );

  const hook = renderHook(() => useAzureTTS(options), { wrapper });
  cleanup = () => {
    hook.unmount();
    queryClient.clear();
    installed.restore();
  };

  return { ...hook, backend: installed.backend };
}

describe("useAzureTTS routing", () => {
  it("bypasses munsit-tts for Gulf learners when an explicit en- voice is passed", async () => {
    const { result, backend } = renderTts(
      { text: "market", voice: "en-US-JennyNeural" },
      "Gulf",
    );

    await waitFor(() => expect(result.current.ttsUrl).toBeTruthy());

    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
    expect(backend.callsTo("azure-tts")).toHaveLength(1);
    expect(backend.lastCallTo("azure-tts")?.body).toEqual({
      text: "market",
      voice: "en-US-JennyNeural",
    });
  });

  it("bypasses munsit-tts for any non-ar- voice regardless of active dialect", async () => {
    const { result, backend } = renderTts(
      { text: "bonjour", voice: "fr-FR-DeniseNeural" },
      "Gulf",
    );

    await waitFor(() => expect(result.current.ttsUrl).toBeTruthy());

    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
    expect(backend.callsTo("azure-tts")).toHaveLength(1);
    expect(backend.lastCallTo("azure-tts")?.body).toEqual({
      text: "bonjour",
      voice: "fr-FR-DeniseNeural",
    });
  });

  it("routes dialect='English' to azure-tts with the default English voice", async () => {
    const { result, backend } = renderTts(
      { text: "pen", dialect: "English" },
      "Gulf",
    );

    await waitFor(() => expect(result.current.ttsUrl).toBeTruthy());

    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
    expect(backend.callsTo("azure-tts")).toHaveLength(1);
    expect(backend.lastCallTo("azure-tts")?.body).toEqual({
      text: "pen",
      voice: "en-US-JennyNeural",
    });
  });

  it("routes Gulf Arabic requests to munsit-tts when no non-Arabic voice is set", async () => {
    const { result, backend } = renderTts({ text: "مرحبا" }, "Gulf");

    await waitFor(() => expect(result.current.ttsUrl).toBeTruthy());

    expect(backend.callsTo("munsit-tts")).toHaveLength(1);
    expect(backend.lastCallTo("munsit-tts")?.body).toEqual({ text: "مرحبا" });
    expect(backend.callsTo("azure-tts")).toHaveLength(0);
  });

  it("routes Egyptian Arabic requests to azure-tts with the Egyptian voice", async () => {
    const { result, backend } = renderTts({ text: "أهلاً", dialect: "Egyptian" }, "Gulf");

    await waitFor(() => expect(result.current.ttsUrl).toBeTruthy());

    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
    expect(backend.callsTo("azure-tts")).toHaveLength(1);
    expect(backend.lastCallTo("azure-tts")?.body).toEqual({
      text: "أهلاً",
      voice: "ar-EG-ShakirNeural",
    });
  });

  it("does not fire any TTS request when skip is true", async () => {
    const { backend } = renderTts(
      { text: "market", voice: "en-US-JennyNeural", skip: true },
      "Gulf",
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
    expect(backend.callsTo("azure-tts")).toHaveLength(0);
  });
});
