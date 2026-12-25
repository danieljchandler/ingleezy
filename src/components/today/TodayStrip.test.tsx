import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aUserVocabulary, daysAgo, many, vocabId } from "@/test/support/factories";
import { renderWithProviders } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { TodayStrip } from "./TodayStrip";

/** Today, in short, at the top of the Learn page: the way in, what is due, and two tasks. */

let cleanup: (() => void) | undefined;
beforeEach(() => localStorage.clear());
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  cleanup?.();
  cleanup = undefined;
});

function render(seed: (backend: SupabaseBackend) => void) {
  const harness = renderWithProviders(<TodayStrip />, { persona: "free", seed });
  cleanup = harness.cleanup;
  return harness;
}

describe("TodayStrip", () => {
  it("leads to Today with the day's progress in words", async () => {
    render(() => {});

    const heading = await screen.findByRole("link", { name: /خطة اليوم/ });
    expect(heading).toHaveAttribute("href", "/today");
    expect(heading).toHaveTextContent(/أنجزت 0 من 3 · \d+ من 100 نقطة/);
  });

  it("puts the due cards above the tasks, once, and keeps to two tasks", async () => {
    render((backend) =>
      backend.db.seed("user_vocabulary", many(aUserVocabulary, 3, (index) => ({ id: vocabId(index), next_review_at: daysAgo(1) }))),
    );

    const due = await screen.findByRole("link", { name: /3 مستحقة للمراجعة/ });
    const links = screen.getAllByRole("link");
    expect(links.indexOf(due)).toBe(1);
    expect(links).toHaveLength(4);
    expect(links.filter((link) => link.getAttribute("href") === "/review")).toHaveLength(1);
  });
});
