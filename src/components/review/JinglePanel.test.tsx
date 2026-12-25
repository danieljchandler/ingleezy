import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { JinglePanel } from "./JinglePanel";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const mount = (over: Partial<React.ComponentProps<typeof JinglePanel>> = {}) => {
  const props = { audioUrl: null, lyrics: null, loading: false, onPlay: vi.fn(), onRegenerate: vi.fn(), sentenceContext: {}, ...over };
  cleanup = renderWithProviders(<JinglePanel {...props} />).cleanup;
  return props;
};

describe("JinglePanel", () => {
  it("offers to make the first one, with nothing to redo yet", () => {
    const { onPlay } = mount();
    fireEvent.click(screen.getByRole("button", { name: "ولّد أنشودة" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "أعد توليد الأنشودة" })).not.toBeInTheDocument();
  });

  it("cannot be asked twice while one is being made", () => {
    mount({ loading: true, audioUrl: "https://cdn.test/old.mp3" });
    expect(screen.getByRole("button", { name: "جارٍ الإنشاء..." })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "أعد توليد الأنشودة" })).not.toBeInTheDocument();
  });

  it("keeps the words folded until asked for", () => {
    const { onRegenerate } = mount({ audioUrl: "https://cdn.test/a.mp3", lyrics: "la la" });
    fireEvent.click(screen.getByRole("button", { name: "أعد توليد الأنشودة" }));
    expect(onRegenerate).toHaveBeenCalledTimes(1);

    const toggle = screen.getByRole("button", { name: "كلمات الأنشودة" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "أخفِ الكلمات" })).toHaveAttribute("aria-expanded", "true");
  });
});
