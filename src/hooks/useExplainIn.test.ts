import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useExplainIn } from "./useExplainIn";

afterEach(() => localStorage.clear());

it("explains in the dialect until the learner asks for Fusha, then remembers", () => {
  const { result } = renderHook(() => useExplainIn());
  expect(result.current[0]).toBe("dialect");
  act(() => result.current[1]("fusha"));
  expect(result.current[0]).toBe("fusha");
  expect(renderHook(() => useExplainIn()).result.current[0]).toBe("fusha");
});
