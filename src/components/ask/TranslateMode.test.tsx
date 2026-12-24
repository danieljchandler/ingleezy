import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import TranslateMode from "./TranslateMode";

/**
 * The Translate mode of the Ask page: the old Translate page's body without
 * the page around it. English in, a sentence-by-sentence breakdown in the
 * learner's dialect out. What the Ask page adds is a question to start from
 * and a signal when there is an answer to look at another way.
 */

const TRANSLATION = {
  detected_dialect: "Gulf",
  used_dialect: "Gulf",
  sentences: [
    {
      english: "How are you today?",
      arabic: "شخبارك اليوم؟",
      literal: "كيف أنت اليوم؟",
      note: "تحية يومية بين الأصحاب.",
    },
  ],
};

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function renderMode(props: Parameters<typeof TranslateMode>[0] = {}) {
  const harness = renderWithProviders(<TranslateMode {...props} />, {
    persona: "free",
    seed: (backend) => {
      backend.stubFunction("translate-text", TRANSLATION);
      backend.db.seed("saved_text_translations", []);
    },
  });
  cleanup = harness.cleanup;
  return harness;
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "ترجم" }));

describe("starting from the Ask page's question", () => {
  it("puts the question in the box, translates it once and says what was answered", async () => {
    const onAnswered = vi.fn();
    const { backend } = renderMode({ initialQuery: "  How are you today?  ", onAnswered });

    expect(await screen.findByText("شخبارك اليوم؟")).toBeInTheDocument();
    expect(screen.getByText("تحية يومية بين الأصحاب.")).toBeInTheDocument();
    expect(backend.callsTo("translate-text")).toHaveLength(1);
    expect(backend.lastCallTo("translate-text")?.body).toMatchObject({
      text: "How are you today?",
      dialect: "Gulf",
    });
    await waitFor(() => expect(onAnswered).toHaveBeenLastCalledWith("How are you today?"));
    // The box shows what was sent.
    expect(screen.getByRole("textbox")).toHaveValue("How are you today?");
  });

  it("takes only the first 4000 characters of a handed-over question", async () => {
    const { backend } = renderMode({ initialQuery: "a".repeat(4100) });

    await screen.findByText("شخبارك اليوم؟");
    const sent = (backend.lastCallTo("translate-text")?.body as { text: string }).text;
    expect(sent).toHaveLength(4000);
    expect(screen.getByRole("textbox")).toHaveValue(sent);
  });

  it("answers nothing, and reports nothing, with no question", async () => {
    const onAnswered = vi.fn();
    const { backend } = renderMode({ onAnswered });

    await waitFor(() => expect(onAnswered).toHaveBeenLastCalledWith(null));
    expect(backend.callsTo("translate-text")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "ترجم" })).toBeDisabled();
  });
});

describe("when the translator fails", () => {
  it("says so where the answer would be, keeps the text and asks again on a tap", async () => {
    const { backend } = renderMode();
    backend.stubFunctionFailure("translate-text");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "How are you today?" } });
    submit();

    const retry = await screen.findByRole("button", { name: "أعد المحاولة" });
    expect(screen.getByRole("textbox")).toHaveValue("How are you today?");

    backend.stubFunction("translate-text", TRANSLATION);
    fireEvent.click(retry);
    expect(await screen.findByText("شخبارك اليوم؟")).toBeInTheDocument();
  });

  it("offers the plan, not a retry, once the day's allowance is used", async () => {
    const { backend } = renderMode();
    backend.stubFunctionCapped("translate-text");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "How are you today?" } });
    submit();

    expect(await screen.findByRole("link", { name: "رقِّ اشتراكك" })).toHaveAttribute("href", "/pricing");
    expect(screen.queryByRole("button", { name: "أعد المحاولة" })).not.toBeInTheDocument();
  });

  it("does not show a reply without sentences as an empty answer", async () => {
    const { backend } = renderMode();
    backend.stubFunction("translate-text", { detected_dialect: "Gulf", sentences: [] });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "How are you today?" } });
    submit();

    expect(await screen.findByRole("button", { name: "أعد المحاولة" })).toBeInTheDocument();
  });
});

describe("working the box itself", () => {
  it("translates what is typed and takes the answer back when cleared", async () => {
    const onAnswered = vi.fn();
    renderMode({ onAnswered });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "How are you today?" } });
    submit();
    expect(await screen.findByText("شخبارك اليوم؟")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /امسح/ }));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.queryByText("شخبارك اليوم؟")).not.toBeInTheDocument();
    await waitFor(() => expect(onAnswered).toHaveBeenLastCalledWith(null));
  });

  it("reports the text that was sent, not what the box says by the time the answer lands", async () => {
    const onAnswered = vi.fn();
    renderMode({ onAnswered });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "How are you today?" } });
    submit();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Something else" } });

    expect(await screen.findByText("شخبارك اليوم؟")).toBeInTheDocument();
    expect(onAnswered).toHaveBeenLastCalledWith("How are you today?");
  });

  it("will not send text past what the model accepts", async () => {
    const { backend } = renderMode();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a".repeat(4100) } });
    submit();

    expect(backend.callsTo("translate-text")).toHaveLength(0);
  });

  it("fills the box from an example", () => {
    renderMode();

    fireEvent.click(screen.getByRole("button", { name: "رسالة" }));

    expect(screen.getByRole("textbox")).not.toHaveValue("");
  });

  it("saves the whole analysis, once", async () => {
    const { backend } = renderMode({ initialQuery: "How are you today?" });
    await screen.findByText("شخبارك اليوم؟");

    fireEvent.click(await screen.findByRole("button", { name: /احفظ الترجمة/ }));

    await waitFor(() => expect(backend.db.rows("saved_text_translations")).toHaveLength(1));
    const saved = backend.db.rows("saved_text_translations")[0];
    expect(saved.source_text).toBe("How are you today?");
    expect(await screen.findByRole("button", { name: /محفوظة/ })).toBeDisabled();
  });
});
