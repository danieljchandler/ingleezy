import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import HowDoISayMode from "./HowDoISayMode";

/**
 * How do I say, as a mode of the Ask page: Arabic (or a situation, or a pasted
 * chat) in, the English people actually say out. The edge-function call is
 * the one the old page made; the Ask page adds a question to start from.
 */

const RESULT = {
  phrase: "تعبان مرة",
  inputMode: "translation",
  detectedContext: "عبارة يومية",
  translations: [
    { english: "I'm exhausted", arabic: "تعبان مرة", phonetic_ar: "آيم إجزوستد", context: "casual", naturalness: 5, isPreferred: true },
    { english: "I'm really tired", arabic: "تعبان جداً", phonetic_ar: "آيم ريلي تايرد", context: "", naturalness: 4, isPreferred: false },
  ],
  vocabulary: [{ english: "exhausted", arabic: "منهك" }],
  usageNotes_ar: "الأولى أقوى من الثانية.",
};

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function renderMode(
  props: Parameters<typeof HowDoISayMode>[0] = {},
  response: unknown = { success: true, result: RESULT },
) {
  const harness = renderWithProviders(<HowDoISayMode {...props} />, {
    persona: "free",
    seed: (backend) => {
      backend.stubFunction("how-do-i-say", response);
      backend.db.seed("user_vocabulary", []);
      backend.db.seed("user_phrases", []);
    },
  });
  cleanup = harness.cleanup;
  return harness;
}

describe("starting from the Ask page's question", () => {
  it("asks it once, in the learner's dialect, and says what was answered", async () => {
    const onAnswered = vi.fn();
    const { backend } = renderMode({ initialQuery: "تعبان مرة", onAnswered });

    expect(await screen.findByText("I'm exhausted")).toBeInTheDocument();
    expect(screen.getByText("الأولى أقوى من الثانية.")).toBeInTheDocument();
    expect(backend.callsTo("how-do-i-say")).toHaveLength(1);
    expect(backend.lastCallTo("how-do-i-say")?.body).toEqual({ phrase: "تعبان مرة", dialect: "Gulf" });
    await waitFor(() => expect(onAnswered).toHaveBeenLastCalledWith("تعبان مرة"));
    // The instructions fold away when the page opens on an answer.
    expect(screen.queryByText("ترجم عبارة")).not.toBeInTheDocument();
  });

  it("asks nothing, and reports nothing, with no question", async () => {
    const onAnswered = vi.fn();
    const { backend } = renderMode({ onAnswered });

    await waitFor(() => expect(onAnswered).toHaveBeenLastCalledWith(null));
    expect(backend.callsTo("how-do-i-say")).toHaveLength(0);
    expect(screen.getByText("ترجم عبارة")).toBeInTheDocument();
  });
});

describe("working the box itself", () => {
  it("asks on Enter, and starts over on «جرّب عبارة أخرى»", async () => {
    const onAnswered = vi.fn();
    renderMode({ onAnswered });

    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "تعبان مرة" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(await screen.findByText("I'm exhausted")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /جرّب عبارة أخرى/ }));
    expect(screen.queryByText("I'm exhausted")).not.toBeInTheDocument();
    await waitFor(() => expect(onAnswered).toHaveBeenLastCalledWith(null));
  });

  it("fills the box from an example, without asking", () => {
    const { backend } = renderMode();

    fireEvent.click(screen.getByRole("button", { name: "شكراً جزيلاً" }));

    expect(screen.getByRole("textbox")).toHaveValue("شكراً جزيلاً");
    expect(backend.callsTo("how-do-i-say")).toHaveLength(0);
  });

  it("folds the instructions away and back", () => {
    renderMode();
    const toggle = screen.getByRole("button", { name: /كيف تستخدم هذه الصفحة/ });

    fireEvent.click(toggle);
    expect(screen.queryByText("ترجم عبارة")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText("ترجم عبارة")).toBeInTheDocument();
  });

  it("says so when the function fails, and shows no answer", async () => {
    const onAnswered = vi.fn();
    const { backend } = renderMode({ onAnswered }, { success: false, error: "boom" });

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "تعبان" } });
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));

    const retry = await screen.findByRole("button", { name: "أعد المحاولة" });
    expect(screen.queryByText("I'm exhausted")).not.toBeInTheDocument();
    // The function's own words are for the log, not the learner.
    expect(screen.queryByText("boom")).not.toBeInTheDocument();

    fireEvent.click(retry);
    await waitFor(() => expect(backend.callsTo("how-do-i-say")).toHaveLength(2));
    expect(backend.lastCallTo("how-do-i-say")?.body).toMatchObject({ phrase: "تعبان" });
    expect(onAnswered).toHaveBeenLastCalledWith(null);
  });
});

describe("saving", () => {
  it("saves a phrase and a word, each once", async () => {
    const { backend } = renderMode({ initialQuery: "تعبان مرة" });
    await screen.findByText("I'm exhausted");

    fireEvent.click(screen.getAllByTitle("احفظ العبارة")[0]);
    await waitFor(() => expect(backend.db.rows("user_phrases")).toHaveLength(1));
    expect(backend.db.rows("user_phrases")[0]).toMatchObject({
      phrase_english: "I'm exhausted",
      phrase_arabic: "تعبان مرة",
    });

    fireEvent.click(screen.getByTitle("احفظ الكلمة"));
    await waitFor(() => expect(backend.db.rows("user_vocabulary")).toHaveLength(1));
    expect(await screen.findAllByTitle("محفوظة")).toHaveLength(2);
  });
});
