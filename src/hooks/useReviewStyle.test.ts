import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aProfile } from "@/test/support/factories";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { useReviewStyle } from "./useReviewStyle";

const KEY = "ingleezy:review-style";

let cleanup: (() => void) | undefined;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  localStorage.clear();
});

function render(seed: (backend: SupabaseBackend) => void, persona: "free" | "anonymous" = "free") {
  const rendered = renderHookWithProviders(() => useReviewStyle(), { persona, seed });
  cleanup = rendered.cleanup;
  return rendered;
}

describe("useReviewStyle", () => {
  it("defaults to flashcards and takes profile value over device cache", async () => {
    localStorage.setItem(KEY, "quiz");
    const { result } = render((b) => b.db.seed("profiles", [aProfile({ review_style: "flashcards" })]));
    await waitFor(() => expect(result.current.style).toBe("flashcards"));
  });

  it("keeps device answer when profile is null or fails", async () => {
    localStorage.setItem(KEY, "quiz");
    const { result } = render((b) => b.db.seed("profiles", [aProfile({ review_style: null })]));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(result.current.style).toBe("quiz");
  });

  it("writes changes to device cache and profile", async () => {
    const { result, backend } = render((b) => b.db.seed("profiles", [aProfile({ review_style: null })]));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

    act(() => result.current.setStyle("quiz"));
    expect(result.current.style).toBe("quiz");
    expect(localStorage.getItem(KEY)).toBe("quiz");
    await waitFor(() => expect(backend.db.rows("profiles")[0].review_style).toBe("quiz"));
  });

  it("keeps device answer when profile write fails", async () => {
    const { result, backend } = render((b) => b.db.seed("profiles", [aProfile({ review_style: null })]));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    backend.db.failNextWrite("profiles", 400, { code: "PGRST204", message: "column does not exist" });

    act(() => result.current.setStyle("quiz"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(result.current.style).toBe("quiz");
    expect(backend.db.rows("profiles")[0].review_style).toBeNull();
  });

  it("does not let a late initial remote fetch clobber a local pick", async () => {
    const { result } = render((b) => {
      b.db.seed("profiles", [aProfile({ review_style: "flashcards" })]);
    });

    // Pick quiz immediately before the initial remote fetch resolves
    act(() => result.current.setStyle("quiz"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(result.current.style).toBe("quiz");
    expect(localStorage.getItem(KEY)).toBe("quiz");
  });
});
