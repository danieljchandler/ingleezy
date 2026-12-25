import { act, screen, waitFor } from "@testing-library/react";
import { Brain } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import type { TodayTask } from "@/hooks/useTodayQueue";
import { renderWithProviders } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { DueBand } from "./DueBand";

/** What is due, on one line. Its silence means "nothing is due", so it may never be silent about a failure. */

let cleanup: (() => void) | undefined;
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
});

const review: TodayTask = {
  id: "flashcards", title: "راجع 12 كلمة", route: "/review", estMinutes: 5, icon: Brain, done: false, xpEstimate: 10, countBadge: "12",
};

function render(task: TodayTask | undefined, seed?: (backend: SupabaseBackend) => void) {
  const harness = renderWithProviders(<DueBand review={task} />, { persona: "free", seed });
  cleanup = harness.cleanup;
  return harness;
}

describe("DueBand", () => {
  it("says how many, how long, and leads to the session over every deck", () => {
    render(review);

    const link = screen.getByRole("link", { name: /12 مستحقة للمراجعة/ });
    expect(link).toHaveAttribute("href", "/review");
    expect(link).toHaveTextContent("5 دقائق تقريباً");
  });

  it("draws nothing when nothing is due", async () => {
    const { container, backend } = render(undefined);

    await waitFor(() => expect(backend.db.readsOf("word_reviews").length).toBeGreaterThan(0));
    expect(container.querySelector("a, [role=status]")).toBeNull();
  });

  it("says the count did not load, with a way to ask again", async () => {
    render(undefined, (backend) => {
      backend.db.failAlways("word_reviews", 500);
      backend.db.failAlways("user_vocabulary", 500);
    });

    expect(await screen.findByText("تعذّر تحميل مراجعاتك", {}, { timeout: 10_000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "أعد المحاولة" })).toBeInTheDocument();
  });
});
