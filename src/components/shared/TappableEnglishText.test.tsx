import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkUnknownsProvider, useMarkUnknowns } from "@/contexts/MarkUnknownsContext";
import { renderWithProviders } from "@/test/support/react/harness";
import { TappableEnglishText } from "./TappableEnglishText";

/**
 * A word in a text answers a tap in one of two ways: its meaning, or, while the
 * reader is marking what they don't know, a mark and nothing else.
 */

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

const Marks = () => {
  const { enabled, setEnabled, unknowns } = useMarkUnknowns();
  return (
    <>
      <button type="button" onClick={() => setEnabled(!enabled)}>mode</button>
      <output>{[...unknowns.values()].map((w) => `${w.english}|${w.sentence_english}`).join(",")}</output>
    </>
  );
};

function render() {
  const harness = renderWithProviders(
    <MarkUnknownsProvider>
      <Marks />
      <TappableEnglishText text="The market opened." sentenceArabic="فتح السوق." source="reading" onSaveWord={vi.fn()} />
    </MarkUnknownsProvider>,
    { persona: "free", seed: (b) => b.stubFunction("translate-phrase", { translation: "سوق" }) },
  );
  cleanup = harness.cleanup;
  return harness;
}

describe("a tapped word", () => {
  it("shows its meaning", async () => {
    render();
    fireEvent.click(screen.getByRole("button", { name: "market" }));
    expect(await screen.findByText("سوق")).toBeInTheDocument();
  });

  it("is marked instead while marking, with its sentence, and unmarked by a second tap", async () => {
    const { backend } = render();
    fireEvent.click(screen.getByText("mode"));
    fireEvent.click(screen.getByRole("button", { name: "market" }));

    expect(screen.getByRole("status")).toHaveTextContent("market|The market opened.");
    await act(async () => {});
    // Marking is for reading on: no lookup, no popover.
    expect(backend.callsTo("translate-phrase")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "market" }));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
