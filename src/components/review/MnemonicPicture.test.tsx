import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callLearnerTool = vi.hoisted(() => vi.fn());
vi.mock("@/lib/learnerTools", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/learnerTools")>()),
  callLearnerTool,
}));

import { LearnerToolError } from "@/lib/learnerTools";
import { MnemonicPicture } from "./MnemonicPicture";

const onMade = vi.fn();
const show = (over: Partial<Parameters<typeof MnemonicPicture>[0]> = {}) => (
  <MnemonicPicture deck="user_vocabulary" id="v-1" english="market" imageUrl={null} onMade={onMade} {...over} />
);

beforeEach(() => {
  callLearnerTool.mockReset();
  onMade.mockReset();
});

describe("MnemonicPicture", () => {
  it("asks for the card's picture with the learner's idea and passes it up", async () => {
    callLearnerTool.mockResolvedValue({ image_url: "https://x/pic.png", idea: "A market on a boat" });
    render(show());

    fireEvent.change(screen.getByLabelText("فكرتك للصورة"), { target: { value: "  a boat " } });
    fireEvent.click(screen.getByRole("button", { name: "ارسم الصورة" }));

    await waitFor(() => expect(onMade).toHaveBeenCalledWith("https://x/pic.png"));
    expect(callLearnerTool).toHaveBeenCalledWith("mnemonic_image", { deck: "user_vocabulary", id: "v-1", idea: "a boat" });
    expect(await screen.findByText("A market on a boat")).toBeInTheDocument();
  });

  it("shows the kept picture and offers another", () => {
    render(show({ imageUrl: "https://x/old.png" }));
    expect(screen.getByRole("img", { name: /market/ })).toHaveAttribute("src", "https://x/old.png");
    expect(screen.getByRole("button", { name: "ارسمها من جديد" })).toBeEnabled();
  });

  it("says what went wrong and lets the learner try again", async () => {
    callLearnerTool.mockRejectedValue(new LearnerToolError("tool_failed", "الخدمة مشغولة"));
    render(show());
    fireEvent.click(screen.getByRole("button", { name: "ارسم الصورة" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("الخدمة مشغولة");
    expect(onMade).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "ارسم الصورة" })).toBeEnabled();
  });

  it("treats an answer without a picture as a failure", async () => {
    callLearnerTool.mockResolvedValue({ idea: "no image" });
    render(show());
    fireEvent.click(screen.getByRole("button", { name: "ارسم الصورة" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onMade).not.toHaveBeenCalled();
  });

  it("does not show one card's idea under the next card", async () => {
    let finish: (value: unknown) => void = () => {};
    callLearnerTool.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { rerender } = render(show());
    fireEvent.click(screen.getByRole("button", { name: "ارسم الصورة" }));
    rerender(show({ id: "v-2", english: "queue" }));
    finish({ image_url: "https://x/pic.png", idea: "A market on a boat" });

    // Kept for the card it was drawn for, silent on the one now showing.
    await waitFor(() => expect(onMade).toHaveBeenCalled());
    expect(screen.queryByText("A market on a boat")).toBeNull();
    expect(screen.getByRole("button", { name: "ارسم الصورة" })).toBeEnabled();
  });
});
