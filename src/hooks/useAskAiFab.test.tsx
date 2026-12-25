import { act } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useAskAiFabVisible, useHideAskAiFab } from "./useAskAiFab";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

async function visibleOn(route: string, hiders: boolean[] = [], persona: "free" | "anonymous" = "free") {
  const { result, cleanup: done } = renderHookWithProviders(
    () => {
      useHideAskAiFab(hiders[0] ?? false);
      useHideAskAiFab(hiders[1] ?? false);
      return useAskAiFabVisible();
    },
    { persona, route },
  );
  cleanup = done;
  await settle();
  return result.current;
}

describe("the floating Ask AI button", () => {
  it("shows for a signed-in learner on a page that has no other way in", async () => {
    expect(await visibleOn("/listen/ep1")).toBe(true);
  });

  it("stays away from visitors and from pages that have their own chip", async () => {
    expect(await visibleOn("/listen/ep1", [], "anonymous")).toBe(false);
    cleanup?.();
    expect(await visibleOn("/review")).toBe(false);
  });

  it("steps aside while anything asks it to, and two askers cannot un-hide each other", async () => {
    expect(await visibleOn("/listen/ep1", [true, true])).toBe(false);
    cleanup?.();
    expect(await visibleOn("/listen/ep1", [true, false])).toBe(false);
  });
});
