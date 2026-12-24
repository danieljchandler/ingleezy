import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useSaveTappedWord } from "./useSaveTappedWord";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function render(persona: "free" | "anonymous") {
  const harness = renderHookWithProviders(() => useSaveTappedWord("translate-text"), {
    persona,
    seed: (backend) => backend.db.seed("user_vocabulary", []),
  });
  cleanup = harness.cleanup;
  return harness;
}

const WORD = { english: "coffee", arabic: "قهوة", sentenceText: "تعال نشرب قهوة.", sentenceEnglish: "Come have coffee." };

describe("useSaveTappedWord", () => {
  it("keeps the word with the sentence it was met in", async () => {
    const { result, backend } = render("free");
    await waitFor(() => {
      act(() => result.current(WORD));
      expect(backend.db.rows("user_vocabulary").length).toBeGreaterThan(0);
    });

    expect(backend.db.rows("user_vocabulary")[0]).toMatchObject({
      word_english: "coffee",
      word_arabic: "قهوة",
      source: "translate-text",
      sentence_text: "تعال نشرب قهوة.",
      sentence_english: "Come have coffee.",
    });
  });

  it("writes nothing for a visitor", async () => {
    const { result, backend } = render("anonymous");
    act(() => result.current(WORD));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(backend.db.rows("user_vocabulary")).toHaveLength(0);
  });
});
