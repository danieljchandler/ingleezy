import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { VideoDebriefCard } from "./VideoDebriefCard";

/** The way from a clip into its debrief: always there, marked paid for a free learner. */

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("VideoDebriefCard", () => {
  it("links to the clip's debrief and counts the words saved", async () => {
    const rendered = renderWithProviders(<VideoDebriefCard videoId="v1" savedCount={3} />, { persona: "standard" });
    cleanup = rendered.cleanup;
    const card = screen.getByTestId("video-debrief-card");
    expect(card).toHaveAttribute("href", "/debrief/v1");
    expect(card).toHaveTextContent("حفظتها (3)");
    await waitFor(() => expect(card).not.toHaveTextContent("مدفوعة"));
  });

  it("marks the debrief paid for a free learner", async () => {
    const rendered = renderWithProviders(<VideoDebriefCard videoId="v1" savedCount={0} />, { persona: "free" });
    cleanup = rendered.cleanup;
    const card = screen.getByTestId("video-debrief-card");
    expect(card).toHaveTextContent("الكلمات التي لم تكن متأكداً منها");
    await waitFor(() => expect(card).toHaveTextContent("مدفوعة"));
  });
});
