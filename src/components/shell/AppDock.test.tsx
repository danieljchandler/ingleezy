import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { AskAiFab } from "@/components/assistant/AskAiFab";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { AppDock, activeSlot, shouldShowDock, slotOwns } from "./AppDock";

/**
 * The dock: المقاطع · تعلّم · اسأل · مراجعة · أنا.
 *
 * Each tab owns a family of routes, so the right one stays lit on the pages it
 * leads to. Getting that wrong is quiet: every link still works, but the
 * learner loses track of where they are.
 */

let cleanup: (() => void) | undefined;

afterEach(async () => {
  // The providers resolve a session in the background; let it land before the
  // stubbed fetch is restored, or it escapes as a real network request.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
});

function AssistantState() {
  return <output>{useAiAssistant().isOpen ? "open" : "closed"}</output>;
}

function render(route: string, persona: "free" | "anonymous" = "free") {
  const harness = renderWithProviders(
    <>
      <AppDock />
      <AskAiFab />
      <AssistantState />
    </>,
    { persona, route },
  );
  cleanup = harness.cleanup;
  return harness;
}

const dock = () => screen.findByRole("navigation", { name: "التنقل الرئيسي" });

describe("the slots", () => {
  it("are four places and Ask between them, in order", async () => {
    render("/library");
    const nav = await dock();

    expect(within(nav).getAllByRole("listitem").map((li) => li.textContent?.replace(/\d.*/, ""))).toEqual([
      "المقاطع", "تعلّم", "اسأل", "مراجعة", "أنا",
    ]);
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/", "/library", "/review", "/me",
    ]);
  });

  it("opens the assistant from Ask without leaving the page", async () => {
    render("/library");
    const nav = await dock();

    fireEvent.click(within(nav).getByRole("button", { name: "اسأل الذكاء" }));
    expect(screen.getByRole("status")).toHaveTextContent("open");
  });

  it("stands in for the floating Ask AI button while it is on screen", async () => {
    render("/library");
    await dock();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "اسأل الذكاء" })).toHaveLength(1));
  });

  it("is not drawn for a visitor who is not signed in", async () => {
    render("/library", "anonymous");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});

describe("which tab is lit", () => {
  it.each([
    ["/", "/"],
    ["/feed", "/"],
    ["/library", "/library"],
    ["/skills/speak", "/library"],
    ["/discover", "/library"],
    ["/how-do-i-say", "/library"],
    ["/translate", "/library"],
    // Yours, although its parent is a tool: the longer prefix wins.
    ["/translate/saved", "/me"],
    ["/my-words", "/me"],
    ["/settings", "/me"],
    ["/terms", null],
  ])("%s lights %s", (path, slot) => {
    expect(activeSlot(path)).toBe(slot);
  });

  it("marks the lit tab as the current page", async () => {
    render("/skills/listen");
    const nav = await dock();
    expect(within(nav).getByRole("link", { name: "تعلّم" })).toHaveAttribute("aria-current", "page");
  });
});

describe("matching a route to a tab", () => {
  it("never lets '/' claim the whole app", () => {
    expect(slotOwns(["/"], "/")).toBe(true);
    expect(slotOwns(["/"], "/library")).toBe(false);
  });

  it("matches a prefix only at a path boundary", () => {
    expect(slotOwns(["/listen"], "/listen/abc")).toBe(true);
    // /listening is its own page, not a child of /listen.
    expect(slotOwns(["/listen"], "/listening")).toBe(false);
  });
});

describe("where the dock steps aside", () => {
  it("hides over full-screen flows and shows elsewhere", () => {
    for (const path of ["/review", "/discover/abc", "/conversation", "/pronunciation", "/placement", "/placement/c-test", "/print/worksheet"]) {
      expect(shouldShowDock(path), path).toBe(false);
    }
    for (const path of ["/", "/library", "/today", "/skills/speak", "/monologue", "/me"]) {
      expect(shouldShowDock(path), path).toBe(true);
    }
  });
});
