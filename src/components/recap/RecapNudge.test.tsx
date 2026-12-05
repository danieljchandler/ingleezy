import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { markTaskCompletedToday } from "@/lib/todayCompletion";
import { dismissRecapNudge, isRecapNudgeDismissed, recapClock } from "@/lib/recap";
import { RecapNudge } from "./RecapNudge";

/**
 * The strip offering the day's recap: shown on ordinary pages once there is
 * something to go over, gone for the day once done or waved away.
 */

let cleanup: (() => void) | undefined;
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const summary = (over: Record<string, unknown> = {}) => ({
  date: recapClock().localDate,
  windowDays: 1,
  hasContent: true,
  counts: { videos: 1, words: 2, lookups: 0, slips: 0, lessons: 0, stories: 0, chats: 0 },
  headline: "أمس: مقطع واحد وكلمتان",
  firstVideo: "At the café",
  status: "ready",
  ...over,
});

function renderNudge(route: string, body: unknown = summary(), persona: "standard" | "anonymous" = "standard") {
  const rendered = renderWithProviders(<RecapNudge />, {
    persona,
    route,
    seed: (backend) => backend.stubFunction("daily-recap", body),
  });
  cleanup = rendered.cleanup;
  return rendered;
}

describe("RecapNudge", () => {
  it("offers yesterday's recap and links to it", async () => {
    renderNudge("/today");
    const nudge = await screen.findByTestId("recap-nudge");
    expect(nudge).toHaveAccessibleName("مراجعة أمس");
    expect(nudge).toHaveTextContent("أمس: مقطع واحد وكلمتان");
    expect(nudge).toHaveTextContent("راجع «At the café» وكلماتك مع المعلّم");
    expect(screen.getByRole("link", { name: /راجع/ })).toHaveAttribute("href", "/recap");
  });

  it("names the week, without a video, when the window is a week", async () => {
    renderNudge("/today", summary({ windowDays: 7, firstVideo: null }));
    const nudge = await screen.findByTestId("recap-nudge");
    expect(nudge).toHaveAccessibleName("مراجعة الأسبوع");
    expect(nudge).toHaveTextContent("راجعه مع المعلّم في خمس دقائق");
  });

  it("goes away for the day when waved off", async () => {
    renderNudge("/today");
    fireEvent.click(await screen.findByRole("button", { name: "ليس الآن" }));
    expect(screen.queryByTestId("recap-nudge")).not.toBeInTheDocument();
    expect(isRecapNudgeDismissed(recapClock().localDate)).toBe(true);
  });

  it("does not flash on a later page once waved off today", async () => {
    // The harness clears storage on cleanup, so dismiss before this render.
    dismissRecapNudge(recapClock().localDate);
    const rendered = renderNudge("/today");
    const seen: boolean[] = [];
    const observer = new MutationObserver(() => seen.push(Boolean(screen.queryByTestId("recap-nudge"))));
    observer.observe(document.body, { childList: true, subtree: true });
    await waitFor(() => expect(rendered.backend.callsTo("daily-recap").length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    observer.disconnect();
    expect(seen).not.toContain(true);
    expect(screen.queryByTestId("recap-nudge")).not.toBeInTheDocument();
  });

  it("goes away as soon as the recap is done on this device", async () => {
    renderNudge("/today");
    await screen.findByTestId("recap-nudge");
    markTaskCompletedToday("recap");
    await waitFor(() => expect(screen.queryByTestId("recap-nudge")).not.toBeInTheDocument());
  });

  it("stays out of the way over a video and asks nothing there", async () => {
    const rendered = renderNudge("/discover/v1");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("recap-nudge")).not.toBeInTheDocument();
    expect(rendered.backend.callsTo("daily-recap")).toHaveLength(0);
  });

  it("shows nothing when there is nothing to go over or it is already done", async () => {
    const empty = renderNudge("/today", summary({ hasContent: false }));
    await waitFor(() => expect(empty.backend.callsTo("daily-recap").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("recap-nudge")).not.toBeInTheDocument();
    cleanup?.();

    const done = renderNudge("/today", summary({ status: "completed" }));
    await waitFor(() => expect(done.backend.callsTo("daily-recap").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("recap-nudge")).not.toBeInTheDocument();
  });
});
