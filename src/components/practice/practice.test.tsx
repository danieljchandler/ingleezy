import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { AnswerChoice } from "./AnswerChoice";
import { ExerciseSummary } from "./ExerciseSummary";
import { LevelPicker } from "./LevelPicker";

describe("AnswerChoice", () => {
  const choice = (state: { answered: boolean; isAnswer: boolean; isPicked: boolean }, onPick = vi.fn()) => {
    const view = render(<AnswerChoice {...state} onPick={onPick}>went</AnswerChoice>);
    return { ...view, onPick, button: screen.getByRole("button", { name: "went" }) };
  };

  it("takes one answer, as English the translator leaves alone", () => {
    const { button, onPick, container } = choice({ answered: false, isAnswer: true, isPicked: false });
    fireEvent.click(button);
    expect(onPick).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute("data-no-translate");
    expect(screen.getByText("went")).toHaveAttribute("dir", "ltr");
    // Nothing gives the answer away before the pick.
    expect(container.querySelector("svg")).toBeNull();
    expect(button.className).not.toContain("bg-success");
  });

  it("marks the right answer green with a tick", () => {
    const { button, container } = choice({ answered: true, isAnswer: true, isPicked: false });
    expect(button).toBeDisabled();
    expect(button.className).toContain("bg-success");
    expect(container.querySelector(".lucide-check")).not.toBeNull();
  });

  it("marks a wrong pick amber with a cross", () => {
    const { button, container } = choice({ answered: true, isAnswer: false, isPicked: true });
    expect(button.className).toContain("bg-destructive");
    expect(container.querySelector(".lucide-x")).not.toBeNull();
  });
});

it("LevelPicker says which level is on and reports a change", () => {
  const onChange = vi.fn();
  render(<LevelPicker value="beginner" onChange={onChange} />);
  expect(screen.getByRole("button", { name: "مبتدئ" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "متقدّم" }));
  expect(onChange).toHaveBeenCalledWith("advanced");
});

it("ExerciseSummary heads the page with what ended", () => {
  render(<ExerciseSummary title="أنهيت التمرين!" figure="80%" caption="4 / 5 صحيحة" actions={<button>إعادة</button>} />);
  expect(screen.getByRole("heading", { level: 1, name: "أنهيت التمرين!" })).toBeInTheDocument();
  expect(screen.getByText("80%")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "إعادة" })).toBeInTheDocument();
});

it("LoadFailed is announced and offers a retry", () => {
  const onRetry = vi.fn();
  render(<LoadFailed title="تعذّر تحميل القصص" onRetry={onRetry} />);
  expect(screen.getByRole("alert")).toHaveTextContent("تعذّر تحميل القصص");
  fireEvent.click(screen.getByRole("button", { name: "حاول مرة أخرى" }));
  expect(onRetry).toHaveBeenCalledOnce();
});
