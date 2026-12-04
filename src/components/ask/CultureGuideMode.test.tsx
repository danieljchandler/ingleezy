import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { streaming } from "@/test/support/server/functions";
import CultureGuideMode from "./CultureGuideMode";

/**
 * The Culture mode of the Ask page: the old guide's streamed chat, which can
 * now begin with a question the learner brought from another mode.
 */

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function renderMode(props: Parameters<typeof CultureGuideMode>[0] = {}, persona: "free" | "anonymous" = "free") {
  const harness = renderWithProviders(<CultureGuideMode {...props} />, {
    persona,
    seed: (backend) => {
      backend.stubFunction("culture-guide", () => streaming("Bring ", "flowers."));
      backend.db.seed("human_review_requests", []);
    },
  });
  cleanup = harness.cleanup;
  return harness;
}

describe("signed out", () => {
  it("asks for a sign-in instead of a chat, and sends nothing it was handed", async () => {
    const { backend } = renderMode({ initialQuery: "What do I bring?" }, "anonymous");

    expect(await screen.findByText("تسجيل الدخول مطلوب")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("صف موقفك…")).not.toBeInTheDocument();
    expect(backend.callsTo("culture-guide")).toHaveLength(0);
  });
});

describe("signed in", () => {
  it("sends the question it was handed as the first message, once, in the learner's dialect", async () => {
    const { backend } = renderMode({ initialQuery: "  What do I bring to dinner?  " });

    expect(await screen.findByText("Bring flowers.")).toBeInTheDocument();
    expect(backend.callsTo("culture-guide")).toHaveLength(1);
    const body = backend.lastCallTo("culture-guide")?.body as {
      dialect: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.dialect).toBe("Gulf");
    expect(body.messages).toEqual([{ role: "user", content: "What do I bring to dinner?" }]);
  });

  it("offers suggestions until something is asked, and sends one on a tap", async () => {
    const { backend } = renderMode();

    const suggestion = await screen.findByText(/وش السالفة مع البقشيش/);
    expect(backend.callsTo("culture-guide")).toHaveLength(0);
    fireEvent.click(suggestion);

    expect(await screen.findByText("Bring flowers.")).toBeInTheDocument();
  });

  it("answers what is typed, and offers a human review after a first exchange", async () => {
    const { backend } = renderMode();
    const box = await screen.findByPlaceholderText("صف موقفك…");

    fireEvent.change(box, { target: { value: "Greeting a neighbour?" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(await screen.findByText("Bring flowers.")).toBeInTheDocument();
    expect(box).toHaveValue("");

    fireEvent.click(await screen.findByRole("button", { name: /اسأل خبيراً بشرياً/ }));
    await waitFor(() => expect(backend.db.rows("human_review_requests")).toHaveLength(1));
  });
});
