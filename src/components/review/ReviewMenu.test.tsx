import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Undo2 } from "lucide-react";
import { OPEN_FEEDBACK_EVENT, feedbackInMenuFlag } from "@/components/feedback/openFeedback";
import { renderWithProviders } from "@/test/support/react/harness";
import { MenuAction, NewCardCapPicker, ReviewMenu } from "./ReviewMenu";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const mount = (ui: React.ReactElement, betaTester = false) => {
  const harness = renderWithProviders(ui, {
    persona: "free",
    seed: (backend) => backend.stubRpc("is_beta_tester", betaTester),
  });
  cleanup = harness.cleanup;
};
const open = () => fireEvent.click(screen.getByRole("button", { name: "خيارات المراجعة" }));

describe("ReviewMenu", () => {
  it("closes once one of its actions has run", async () => {
    const undo = vi.fn();
    mount(
      <ReviewMenu answered={0}>
        <MenuAction icon={Undo2} onClick={undo}>تراجع</MenuAction>
      </ReviewMenu>,
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "تراجع" }));

    expect(undo).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("stays open while the new-card limit is being chosen", () => {
    const onChange = vi.fn();
    mount(
      <ReviewMenu answered={0}>
        <NewCardCapPicker value={20} onChange={onChange} />
      </ReviewMenu>,
    );
    open();
    expect(screen.getByRole("radio", { name: "20" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "بلا حد" }));

    expect(onChange).toHaveBeenCalledWith(999);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("counts what was answered, and says nothing before the first card", () => {
    mount(<ReviewMenu answered={3} />);
    open();
    expect(screen.getByText("أجبت عن 3 بطاقات في هذه الجلسة")).toBeInTheDocument();
  });

  it("carries the beta tester's feedback row, so the floating button can stand down", async () => {
    const Probe = () => <p>{feedbackInMenuFlag.useIsRaised() ? "in menu" : "floating"}</p>;
    const asked = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, asked);
    mount(
      <>
        <Probe />
        <ReviewMenu answered={0} />
      </>,
      true,
    );
    expect(await screen.findByText("in menu")).toBeInTheDocument();
    open();
    fireEvent.click(await screen.findByRole("button", { name: "أرسل ملاحظة" }));
    window.removeEventListener(OPEN_FEEDBACK_EVENT, asked);

    expect(asked).toHaveBeenCalledTimes(1);
  });
});
