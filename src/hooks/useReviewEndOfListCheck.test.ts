import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { useReviewEndOfListCheck } from "@/hooks/useReviewEndOfListCheck";

describe("useReviewEndOfListCheck", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls onLoaded and clears checking state when refetch succeeds", async () => {
    const { result } = renderHook(() => useReviewEndOfListCheck(100));
    const onLoaded = vi.fn();
    const refetch = vi.fn(async () => ({ isError: false }));

    let ok = false;
    await act(async () => {
      ok = await result.current.run(refetch, onLoaded);
    });

    expect(ok).toBe(true);
    expect(onLoaded).toHaveBeenCalledTimes(1);
    expect(result.current.checking).toBe(false);
    expect(result.current.failed).toBe(false);
  });

  it("sets failed state when refetch returns isError: true and recovers on retry", async () => {
    const { result } = renderHook(() => useReviewEndOfListCheck(100));
    const onLoaded = vi.fn();
    let shouldFail = true;
    const refetch = vi.fn(async () => ({ isError: shouldFail }));

    await act(async () => {
      await result.current.run(refetch, onLoaded);
    });

    expect(result.current.checking).toBe(true);
    expect(result.current.failed).toBe(true);
    expect(onLoaded).not.toHaveBeenCalled();

    shouldFail = false;
    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.checking).toBe(false);
    expect(result.current.failed).toBe(false);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });
});
