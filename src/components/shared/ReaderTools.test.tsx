import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReaderTools } from "./ReaderTools";

afterEach(() => localStorage.clear());

it("switches the Arabic and steps the text size, saying which size is on", () => {
  const onArabic = vi.fn();
  render(<ReaderTools arabic={false} onArabic={onArabic} />);
  fireEvent.click(screen.getByLabelText("أظهر العربية"));
  expect(onArabic).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "حجم النص: عادي" }));
  expect(screen.getByRole("button", { name: "حجم النص: كبير" })).toBeInTheDocument();
});

it("offers no Arabic switch where the page has another way to show it", () => {
  render(<ReaderTools />);
  expect(screen.queryByRole("switch")).toBeNull();
});
