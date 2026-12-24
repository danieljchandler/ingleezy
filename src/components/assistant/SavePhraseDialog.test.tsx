import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { SavePhraseDialog } from "./SavePhraseDialog";

/** Keeping English the tutor said: the meaning is looked up, and the learner has the last word on both halves. */

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function open(translate: unknown = { translation: "على راحتك" }) {
  const onOpenChange = vi.fn();
  const harness = renderWithProviders(<SavePhraseDialog open onOpenChange={onOpenChange} initialEnglish="take your time" />, {
    persona: "free",
    seed: (backend) => {
      backend.stubFunction("translate-phrase", translate);
      backend.db.seed("user_phrases", []);
    },
  });
  cleanup = harness.cleanup;
  return { ...harness, onOpenChange };
}

const meaning = () => screen.getByLabelText("المعنى بالعربية");
const save = () => fireEvent.click(screen.getByRole("button", { name: "احفظ" }));

describe("SavePhraseDialog", () => {
  it("fills in the meaning and saves the English as the thing to learn", async () => {
    const { backend, onOpenChange } = open();
    await waitFor(() => expect(meaning()).toHaveValue("على راحتك"));
    expect(backend.lastCallTo("translate-phrase")?.body).toMatchObject({ direction: "en_to_ar", dialect: "Gulf" });

    fireEvent.change(screen.getByLabelText("الإنجليزية"), { target: { value: "Take your time." } });
    save();

    await waitFor(() => expect(backend.db.rows("user_phrases")).toHaveLength(1));
    expect(backend.db.rows("user_phrases")[0]).toMatchObject({
      phrase_english: "Take your time.",
      phrase_arabic: "على راحتك",
      source: "ask-ai",
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("does not write over a meaning the learner started typing", async () => {
    const { backend } = open();
    fireEvent.change(meaning(), { target: { value: "خذ وقتك" } });

    await waitFor(() => expect(backend.callsTo("translate-phrase")).toHaveLength(1));
    await waitFor(() => expect(meaning()).toHaveAttribute("aria-busy", "false"));
    expect(meaning()).toHaveValue("خذ وقتك");
  });

  it("will not save a card with nothing on its back", async () => {
    const { backend, onOpenChange } = open({ translation: null });
    await waitFor(() => expect(meaning()).toHaveAttribute("aria-busy", "false"));
    save();

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(backend.db.rows("user_phrases")).toHaveLength(0);
  });
});
