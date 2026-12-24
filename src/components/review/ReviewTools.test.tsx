import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewTools } from "./ReviewTools";

const openChat = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AiAssistantContext", () => ({ useAiAssistant: () => ({ openChat }) }));

beforeEach(() => openChat.mockReset());

const tools = (revealed: boolean) => (
  <ReviewTools arabic="كتاب" english="book" revealed={revealed} more={<p>jingle</p>} />
);

describe("ReviewTools", () => {
  it("asks without naming the word while the card is face down", () => {
    render(tools(false));
    fireEvent.click(screen.getByRole("button", { name: "اسأل الذكاء" }));

    // The assistant would otherwise be told the answer, and tell it.
    expect(openChat).toHaveBeenCalledWith(undefined);
  });

  it("hands the word over once the card is turned", () => {
    render(tools(true));
    fireEvent.click(screen.getByRole("button", { name: "اسأل الذكاء" }));
    expect(openChat).toHaveBeenCalledWith({ arabic: "كتاب", english: "book" });
  });

  it("keeps the extras shut until the answer is showing", () => {
    const { rerender } = render(tools(false));
    expect(screen.getByRole("button", { name: "المزيد" })).toBeDisabled();

    rerender(tools(true));
    fireEvent.click(screen.getByRole("button", { name: "المزيد" }));
    expect(screen.getByText("jingle")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "أقل" })).toHaveAttribute("aria-expanded", "true");
  });
});
