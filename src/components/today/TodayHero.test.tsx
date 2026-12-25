import { act, fireEvent, screen } from "@testing-library/react";
import { Brain, Play } from "lucide-react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DiscoverVideo } from "@/hooks/useDiscoverVideos";
import type { TodayTask, TodayTaskId } from "@/hooks/useTodayQueue";
import { getCompletedToday } from "@/lib/todayCompletion";
import { aDiscoverVideo } from "@/test/support/factories";
import { renderWithProviders } from "@/test/support/react/harness";
import { TodayHero } from "./TodayHero";

/**
 * The one next step, and the first tap of a learner's day. What it must get
 * right: send the tap to that step, mark only the clip as it opens (every
 * other task has a completion event of its own), and never show a dead picture.
 */

let cleanup: (() => void) | undefined;
beforeEach(() => localStorage.clear());
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
});

const task = (id: TodayTaskId, title: string, route: string): TodayTask => ({
  id, title, route, estMinutes: 3, icon: id === "flashcards" ? Brain : Play, done: false, xpEstimate: 10,
});
const WATCH = task("listening", "شاهد فيديو اليوم", "/discover/clip-1");
const REVIEW = task("flashcards", "راجع 3 كلمات", "/review");
const CLIP = aDiscoverVideo({
  title: "I'm not gonna lie — that was rough.",
  thumbnail_url: "https://e2e.supabase.co/thumb.jpg",
  cefr_level: "B1",
  duration_seconds: 72,
}) as unknown as DiscoverVideo;

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function render(props: Partial<Parameters<typeof TodayHero>[0]>) {
  const harness = renderWithProviders(
    <>
      <TodayHero next={undefined} video={null} isLoading={false} {...props} />
      <Where />
    </>,
    { persona: "free" },
  );
  cleanup = harness.cleanup;
  return harness;
}
const where = () => screen.getByTestId("where").textContent;

describe("when the next step is today's clip", () => {
  it("shows the clip's picture and its title, left to right", () => {
    const { container } = render({ next: WATCH, video: CLIP });

    expect(container.querySelector("img")).toHaveAttribute("src", "https://e2e.supabase.co/thumb.jpg");
    expect(screen.getByText("I'm not gonna lie — that was rough.")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("B1 · 1:12")).toBeInTheDocument();
  });

  it("opens the clip and marks it watched, because its page has no completion event", () => {
    render({ next: WATCH, video: CLIP });

    fireEvent.click(screen.getByRole("link", { name: /شاهد فيديو اليوم/ }));
    expect(where()).toBe("/discover/clip-1");
    expect([...getCompletedToday()]).toContain("listening");
  });

  it("swaps a dead thumbnail for the drawn word", () => {
    const { container } = render({ next: WATCH, video: CLIP });

    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("link", { name: /شاهد فيديو اليوم/ })).toBeInTheDocument();
  });
});

describe("when it is any other step", () => {
  it("names it, says how long it takes, and opens it without completing it", () => {
    render({ next: REVIEW, video: CLIP });

    const link = screen.getByRole("link", { name: /راجع 3 كلمات/ });
    expect(link).toHaveTextContent("3 دقائق");
    fireEvent.click(link);
    expect(where()).toBe("/review");
    // Reviews mark themselves done when a session finishes, never on a click.
    expect([...getCompletedToday()]).not.toContain("flashcards");
  });
});

describe("when there is no step to show", () => {
  it("waits for the clip lookup rather than showing a step it may replace", () => {
    render({ next: REVIEW, isLoading: true });

    expect(screen.getByRole("status", { name: "جارٍ التحميل" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says the day is done", () => {
    render({});
    expect(screen.getByRole("heading", { name: "أنجزت كل مهام اليوم" })).toBeInTheDocument();
  });
});
