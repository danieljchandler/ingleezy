import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aProfile } from "@/test/support/factories";
import { FSRS6_DEFAULT_WEIGHTS } from "@/lib/spacedRepetition";
import { useFsrsWeights } from "./useFsrsWeights";
import { useAuth } from "@/hooks/useAuth";
import type { SupabaseBackend } from "@/test/support/server/handler";

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

/**
 * The query has run: the user is known and the read is done. isLoading alone
 * is false before the user has loaded, so a null asserted on it alone passes
 * whatever the hook would have returned.
 */
const settled = (result: { current: { userId: string | null; isLoading: boolean } }) =>
  waitFor(() => {
    expect(result.current.userId).not.toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

function render(seed: (backend: SupabaseBackend) => void, persona: "free" | "anonymous" = "free") {
  const rendered = renderHookWithProviders(() => ({ ...useFsrsWeights(), userId: useAuth().user?.id ?? null }), { persona, seed });
  cleanup = rendered.cleanup;
  return rendered;
}

const fitted = [...FSRS6_DEFAULT_WEIGHTS].map((w, i) => (i === 8 ? w + 0.3 : w));

describe("useFsrsWeights", () => {
  it("returns null when the learner has no fit yet", async () => {
    const { result } = render((b) => b.db.seed("profiles", [aProfile({ fsrs_weights: null })]));
    await settled(result);
    expect(result.current.weights).toBeNull();
    expect(result.current.reviews).toBeNull();
  });

  it("returns a stored 21-weight vector as given, with its provenance", async () => {
    const { result } = render((b) =>
      b.db.seed("profiles", [aProfile({ fsrs_weights: fitted, fsrs_weights_fitted_at: "2026-09-01T00:00:00Z", fsrs_weights_reviews: 1500 })]),
    );
    await waitFor(() => expect(result.current.weights).not.toBeNull());
    expect(result.current.weights).toEqual(fitted);
    expect(result.current.fittedAt).toBe("2026-09-01T00:00:00Z");
    expect(result.current.reviews).toBe(1500);
  });

  it("treats a wrong-length or corrupt vector as no fit at all", async () => {
    const { result } = render((b) =>
      b.db.seed("profiles", [aProfile({ fsrs_weights: [1, 2, 3], fsrs_weights_reviews: 999 })]),
    );
    await settled(result);
    expect(result.current.weights).toBeNull();
    expect(result.current.reviews).toBeNull();

    const corrupt = [...fitted]; (corrupt as unknown[])[4] = "seven";
    const second = render((b) => b.db.seed("profiles", [aProfile({ fsrs_weights: corrupt })]));
    await settled(second.result);
    expect(second.result.current.weights).toBeNull();
    second.cleanup();
  });

  it("reads a fit stored with its model revision", async () => {
    const { result } = render((b) =>
      b.db.seed("profiles", [aProfile({ fsrs_weights: { revision: 2, weights: fitted }, fsrs_weights_reviews: 1500 })]),
    );
    await waitFor(() => expect(result.current.weights).not.toBeNull());
    expect(result.current.weights).toEqual(fitted);
  });

  it("drops a pre-revision fit whose replay the invariant guards change, until the learner fits again", async () => {
    // w17 at 0: a same-day Again used to raise a small stability, so the
    // held-out score this fit won on was measured on a replay that no longer runs.
    const stale = fitted.map((w, i) => (i === 17 ? 0 : w));
    const { result } = render((b) => b.db.seed("profiles", [aProfile({ fsrs_weights: stale, fsrs_weights_reviews: 1500 })]));
    await settled(result);
    expect(result.current.weights).toBeNull();
    expect(result.current.reviews).toBeNull();
  });

  it("is null and not loading for a signed-out learner", async () => {
    const { result } = render(() => {}, "anonymous");
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.weights).toBeNull();
  });

  it("rejects out-of-bounds weight vectors", async () => {
    const outOfBounds = [...fitted];
    outOfBounds[0] = 500;
    const { result } = render((b) =>
      b.db.seed("profiles", [aProfile({ fsrs_weights: outOfBounds, fsrs_weights_reviews: 1500 })]),
    );
    await settled(result);
    expect(result.current.weights).toBeNull();
    expect(result.current.reviews).toBeNull();
  });
});
