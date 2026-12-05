import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aProfile } from "@/test/support/factories";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { useInterfaceLanguage } from "./useInterfaceLanguage";

const KEY = "ingleezy:interface-language";

let cleanup: (() => void) | undefined;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  localStorage.clear();
});

function render(seed: (backend: SupabaseBackend) => void, persona: "free" | "anonymous" = "free") {
  const rendered = renderHookWithProviders(() => useInterfaceLanguage(), { persona, seed });
  cleanup = rendered.cleanup;
  return rendered;
}

describe("useInterfaceLanguage", () => {
  it("takes profile value over device cache", async () => {
    localStorage.setItem(KEY, "hybrid");
    const { result } = render((b) => b.db.seed("profiles", [aProfile({ interface_language: "en" })]));
    await waitFor(() => expect(result.current.language).toBe("en"));
  });

  it("keeps device answer when profile is null or fails", async () => {
    localStorage.setItem(KEY, "hybrid");
    const { result } = render((b) => b.db.seed("profiles", [aProfile({ interface_language: null })]));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(result.current.language).toBe("hybrid");
  });

  it("writes changes to device cache and profile", async () => {
    const { result, backend } = render((b) => b.db.seed("profiles", [aProfile({ interface_language: null })]));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

    act(() => result.current.setLanguage("hybrid"));
    expect(result.current.language).toBe("hybrid");
    expect(localStorage.getItem(KEY)).toBe("hybrid");
    await waitFor(() => expect(backend.db.rows("profiles")[0].interface_language).toBe("hybrid"));
  });

  it("keeps device answer when profile write fails", async () => {
    const { result, backend } = render((b) => b.db.seed("profiles", [aProfile({ interface_language: null })]));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    backend.db.failNextWrite("profiles", 400, { code: "PGRST204", message: "column does not exist" });

    act(() => result.current.setLanguage("hybrid"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(result.current.language).toBe("hybrid");
    expect(backend.db.rows("profiles")[0].interface_language).toBeNull();
  });

  it("does not let a late initial remote fetch clobber a local pick", async () => {
    const { result } = render((b) => {
      b.db.seed("profiles", [aProfile({ interface_language: "en" })]);
    });

    // Pick quiz immediately before the initial remote fetch resolves
    act(() => result.current.setLanguage("hybrid"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(result.current.language).toBe("hybrid");
    expect(localStorage.getItem(KEY)).toBe("hybrid");
  });
});
