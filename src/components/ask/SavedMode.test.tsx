import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { TEST_USER_ID } from "@/test/support/factories";
import SavedMode from "./SavedMode";

/**
 * The Saved tab of the Ask page: the translations the learner kept, opened
 * back up from what was stored rather than asked for again.
 */

const row = (over: Record<string, unknown> = {}) => ({
  id: "cccccccc-0000-4000-8000-000000000001",
  user_id: TEST_USER_ID,
  title: "A message from Sam",
  source_text: "How are you today? Come over.",
  source_dialect: null,
  detected_dialect: "Gulf",
  sentences: [
    { english: "How are you today?", arabic: "شخبارك اليوم؟", literal: "كيف أنت اليوم؟", note: "تحية يومية." },
    { english: "Come over.", arabic: "تعال.", literal: "تعال." },
  ],
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...over,
});

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function renderMode(rows: Record<string, unknown>[]) {
  const harness = renderWithProviders(<SavedMode />, {
    persona: "free",
    seed: (backend) => backend.db.seed("saved_text_translations", rows),
  });
  cleanup = harness.cleanup;
  return harness;
}

describe("the Saved tab", () => {
  it("points an empty library back at the translator", async () => {
    const { backend } = renderMode([]);

    await waitFor(() =>
      expect(backend.db.reads.filter((read) => read.table === "saved_text_translations").length).toBeGreaterThan(0),
    );
    expect(await screen.findByText("لم تحفظ أي ترجمة بعد")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ترجم شيئاً" })).toHaveAttribute("href", "/translate");
  });

  it("lists what was kept and opens one with its breakdown, without asking again", async () => {
    const { backend } = renderMode([row()]);

    fireEvent.click(await screen.findByText("A message from Sam"));

    expect(await screen.findByText("شخبارك اليوم؟")).toBeInTheDocument();
    expect(screen.getByText("تحية يومية.")).toBeInTheDocument();
    expect(backend.callsTo("translate-text")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /رجوع/ }));
    expect(await screen.findByText("A message from Sam")).toBeInTheDocument();
  });

  it("deletes only after the learner confirms", async () => {
    const { backend } = renderMode([row()]);

    fireEvent.click(await screen.findByRole("button", { name: "احذف الترجمة المحفوظة" }));
    expect(await screen.findByText("هل تريد حذف هذه الترجمة؟")).toBeInTheDocument();
    expect(backend.db.rows("saved_text_translations")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "احذف" }));
    await waitFor(() => expect(backend.db.rows("saved_text_translations")).toHaveLength(0));
  });

  it("says a failed load is one, and loads again on asking", async () => {
    const harness = renderWithProviders(<SavedMode />, {
      persona: "free",
      seed: (b) => {
        b.db.seed("saved_text_translations", [row()]);
        b.db.failAlways("saved_text_translations", 500);
      },
    });
    cleanup = harness.cleanup;
    const { backend } = harness;

    expect(await screen.findByText("تعذّر تحميل ترجماتك")).toBeInTheDocument();
    expect(screen.queryByText("لم تحفظ أي ترجمة بعد")).not.toBeInTheDocument();

    backend.db.clearFailure("saved_text_translations");
    fireEvent.click(screen.getByRole("button", { name: "أعد المحاولة" }));
    expect(await screen.findByText("A message from Sam")).toBeInTheDocument();
  });
});
