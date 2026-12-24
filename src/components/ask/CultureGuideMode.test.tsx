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

    await waitFor(() => expect(document.body).toHaveTextContent("Bring flowers."));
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

    const suggestion = await screen.findByText(/ما قصة البقشيش/);
    expect(backend.callsTo("culture-guide")).toHaveLength(0);
    fireEvent.click(suggestion);

    await waitFor(() => expect(document.body).toHaveTextContent("Bring flowers."));
  });

  it("answers what is typed, and offers a human review after a first exchange", async () => {
    const { backend } = renderMode();
    const box = await screen.findByPlaceholderText("صف موقفك…");

    fireEvent.change(box, { target: { value: "Greeting a neighbour?" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(document.body).toHaveTextContent("Bring flowers."));
    expect(box).toHaveValue("");

    fireEvent.click(await screen.findByRole("button", { name: /اسأل خبيراً بشرياً/ }));
    await waitFor(() => expect(backend.db.rows("human_review_requests")).toHaveLength(1));
  });

  it("speaks as the learner, so the daily cap can count them", async () => {
    const { backend } = renderMode({ initialQuery: "What do I bring?" });
    await waitFor(() => expect(document.body).toHaveTextContent("Bring flowers."));

    // The session's token, not the app's public key, which no learner's cap can be read from.
    const sent = backend.lastCallTo("culture-guide")?.headers;
    expect(sent?.authorization).toMatch(/^Bearer ./);
    expect(sent?.authorization).not.toBe(`Bearer ${sent?.apikey}`);
  });

  it("asks the same question again after a failure, once", async () => {
    const { backend } = renderMode();
    backend.stubFunctionFailure("culture-guide", 500, { error: "Guide unavailable" });
    fireEvent.change(await screen.findByPlaceholderText("صف موقفك…"), { target: { value: "Tipping?" } });
    fireEvent.click(screen.getByRole("button", { name: "أرسل" }));

    const retry = await screen.findByRole("button", { name: "أعد المحاولة" });
    backend.stubFunction("culture-guide", () => streaming("Yes, tip."));
    fireEvent.click(retry);

    await waitFor(() => expect(document.body).toHaveTextContent("Yes, tip."));
    const body = backend.lastCallTo("culture-guide")?.body as { messages: unknown[] };
    expect(body.messages).toEqual([{ role: "user", content: "Tipping?" }]);
  });
});
