import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserPhrase } from "@/hooks/useUserPhrases";
import type { UserVocabularyWord } from "@/hooks/useUserVocabulary";
import { aUserPhrase, aUserVocabulary, daysFromNow } from "@/test/support/factories";
import { renderWithProviders } from "@/test/support/react/harness";
import { SavedCardDialog, type SavedCard } from "./SavedCardDialog";

/**
 * One saved card and everything that can be done to it. The form is the only
 * place a learner can correct their own words, so what it writes is checked
 * against the stored row, and what it refuses must keep what they typed.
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

const WORD = {
  word_english: "look forward to",
  word_arabic: "يتطلع إلى",
  sentence_english: "I look forward to it.",
  sentence_text: "أتطلع إلى ذلك.",
  tags: ["travel"],
  source: "discover",
  moment_video_id: "clip-1",
  moment_start_ms: 12_500,
  moment_title: "Office small talk",
  next_review_at: daysFromNow(3),
  repetitions: 2,
};
const aWord = (over: Record<string, unknown> = {}) => aUserVocabulary({ ...WORD, ...over }) as unknown as UserVocabularyWord;

function render(card: SavedCard) {
  const handlers = { onClose: vi.fn(), onDelete: vi.fn(), onPicture: vi.fn(), onFamily: vi.fn() };
  const harness = renderWithProviders(<SavedCardDialog card={card} sourceName={() => "اكتشف"} {...handlers} />, {
    persona: "free",
    seed: (backend) => {
      backend.db.seed("user_vocabulary", card.kind === "word" ? [{ ...card.row }] : []);
      backend.db.seed("user_phrases", card.kind === "phrase" ? [{ ...card.row }] : []);
    },
  });
  cleanup = harness.cleanup;
  return { ...harness, ...handlers };
}
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("reading a card", () => {
  it("shows the word, its meaning, its sentence and when it comes back", () => {
    render({ kind: "word", row: aWord() });

    expect(screen.getByRole("heading", { name: "look forward to" })).toBeInTheDocument();
    expect(screen.getByText("يتطلع إلى")).toBeInTheDocument();
    expect(screen.getByText("I look forward to it.")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("المراجعة القادمة بعد 3 أيام")).toBeInTheDocument();
    expect(screen.getByText("#travel")).toBeInTheDocument();
  });

  it("links to the second of the clip the word came from", () => {
    render({ kind: "word", row: aWord() });
    expect(screen.getByRole("link", { name: /شاهد اللحظة/ })).toHaveAttribute("href", "/discover/clip-1?t=12");
  });

  it("offers no moment for a word that has none", () => {
    render({ kind: "word", row: aWord({ moment_video_id: null, source_video_id: null }) });
    expect(screen.queryByRole("link", { name: /شاهد اللحظة/ })).toBeNull();
  });

  it("keeps the learner's own words out of the English chrome", () => {
    render({ kind: "word", row: aWord() });
    // "موعد" once came out as "موعm": the translator read its last letter as "minutes".
    expect(screen.getByText("يتطلع إلى").closest("[data-no-translate]")).not.toBeNull();
    expect(screen.getByText("أتطلع إلى ذلك.").closest("[data-no-translate]")).not.toBeNull();
  });

  it("hands delete, picture and family to the page", () => {
    const row = aWord({ word_family: "look" });
    const { onDelete, onPicture, onFamily } = render({ kind: "word", row });

    press("احذف");
    press("صورة");
    press("look");
    expect(onDelete).toHaveBeenCalledWith({ kind: "word", row });
    expect(onPicture).toHaveBeenCalledWith(row);
    expect(onFamily).toHaveBeenCalledWith("look");
  });
});

describe("editing a word", () => {
  it("saves every field and goes back to reading", async () => {
    const { backend } = render({ kind: "word", row: aWord() });
    press("عدّل");
    type("الكلمة بالإنجليزية", " looking forward to ");
    type("المعنى بالعربية", "متشوق إلى");
    type("جملة بالإنجليزية (اختياري)", "");
    type("الوسوم، وبينها فاصلة", "work، #work, home");
    press("حفظ");

    await waitFor(() => expect(screen.queryByLabelText("الكلمة بالإنجليزية")).toBeNull());
    expect(backend.db.rows("user_vocabulary")[0]).toMatchObject({
      word_english: "looking forward to",
      word_arabic: "متشوق إلى",
      sentence_english: null,
      sentence_text: "أتطلع إلى ذلك.",
      tags: ["work", "home"],
      repetitions: 2,
    });
  });

  it.each([
    ["الكلمة بالإنجليزية", "قهوة", "اكتب النص الإنجليزي بحروف إنجليزية."],
    ["المعنى بالعربية", "  ", "اكتب المعنى بالعربية."],
  ])("refuses a bad %s and writes nothing", (label, value, message) => {
    const { backend } = render({ kind: "word", row: aWord() });
    press("عدّل");
    type(label, value);
    press("حفظ");

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(backend.db.writesTo("user_vocabulary")).toHaveLength(0);
  });

  it("keeps what was typed when the save fails", async () => {
    const { backend } = render({ kind: "word", row: aWord() });
    backend.db.failWrites("user_vocabulary", 500);
    press("عدّل");
    type("المعنى بالعربية", "متشوق إلى");
    press("حفظ");

    expect(await screen.findByRole("alert")).toHaveTextContent("تعذّر الحفظ. حاول مرة أخرى.");
    expect(screen.getByLabelText("المعنى بالعربية")).toHaveValue("متشوق إلى");
  });
});

describe("phrases and new words", () => {
  it("edits a phrase and its note", async () => {
    const row = aUserPhrase({ phrase_english: "Take it easy", phrase_arabic: "على مهلك" }) as unknown as UserPhrase;
    const { backend } = render({ kind: "phrase", row });
    press("عدّل");
    type("ملاحظة (اختياري)", "ودية");
    press("حفظ");

    await waitFor(() =>
      expect(backend.db.rows("user_phrases")[0]).toMatchObject({ phrase_english: "Take it easy", notes: "ودية" }),
    );
  });

  it("adds a word typed by hand, and closes", async () => {
    const { backend, onClose } = render({ kind: "new" });
    // Saving needs the session, which the providers resolve in the background.
    await waitFor(() => expect(backend.db.readsOf("profiles").length).toBeGreaterThan(0));
    type("الكلمة بالإنجليزية", "receipt");
    type("المعنى بالعربية", "فاتورة");
    press("أضف الكلمة");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(backend.db.rows("user_vocabulary")[0]).toMatchObject({
      word_english: "receipt", word_arabic: "فاتورة", source: "manual",
    });
  });
});
