import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ArabicKeyboardHint } from "./ArabicKeyboardHint";

const pointer = (coarse: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: coarse, media: query }) as MediaQueryList);

afterEach(() => vi.restoreAllMocks());

describe("ArabicKeyboardHint", () => {
  it("offers the English word those keys spell, and writes it in on a tap", () => {
    pointer(false);
    const onFix = vi.fn();
    render(<ArabicKeyboardHint value="اثممخ" onFix={onFix} />);
    fireEvent.click(screen.getByRole("button", { name: "hello" }));
    expect(onFix).toHaveBeenCalledWith("hello");
  });

  it("only asks for the English keyboard on a phone, whose keys sit elsewhere", () => {
    pointer(true);
    render(<ArabicKeyboardHint value="اثممخ" onFix={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("بلوحة المفاتيح الإنجليزية");
  });

  it("stays out of the way of English", () => {
    const { container } = render(<ArabicKeyboardHint value="hello" onFix={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
