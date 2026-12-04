import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DebriefQuizCard } from "./DebriefQuizCard";
import type { QuizItem } from "@/lib/videoDebrief";

/**
 * The word quiz: English word and line, Arabic meanings to choose from, and a
 * recall card when there is nothing to choose between.
 */

const choice: QuizItem = {
  id: "q1",
  english: "tired",
  arabic: "تعبان",
  source: "saved",
  options: ["تعبان", "جوعان", "زعلان"],
  answerIndex: 0,
  sentence: "I'm so tired today.",
  sentenceArabic: "أنا تعبان اليوم.",
};
const recall: QuizItem = { id: "q2", english: "late", arabic: "متأخر", source: "looked_up", options: [], answerIndex: -1 };

describe("DebriefQuizCard", () => {
  it("corrects a wrong pick in the line it was heard in, and reports what was chosen", () => {
    const onAnswer = vi.fn();
    const onComplete = vi.fn();
    render(<DebriefQuizCard items={[choice, recall]} onAnswer={onAnswer} onComplete={onComplete} />);

    expect(screen.getByText("tired")).toHaveAttribute("lang", "en");
    expect(screen.getByText("I'm so tired today.")).toBeInTheDocument();
    expect(screen.queryByText(/أنا تعبان اليوم/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "جوعان" }));
    fireEvent.click(screen.getByRole("button", { name: "زعلان" })); // ignored: already answered
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(choice, false);
    expect(screen.getByText("معناها: «تعبان».")).toBeInTheDocument();
    expect(screen.getByText(/أنا تعبان اليوم/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "الكلمة التالية" }));

    // Recall: reveal, then say honestly.
    expect(screen.getByText("بحثت عن معناها")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "اعرض المعنى" }));
    expect(screen.getByText("متأخر")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "عرفتها" }));
    expect(screen.queryByRole("button", { name: "ليس بعد" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "أنهِ الاختبار" }));

    expect(onComplete).toHaveBeenCalledWith([
      { english: "tired", arabic: "تعبان", correct: false, chosen: "جوعان" },
      { english: "late", arabic: "متأخر", correct: true },
    ]);
  });

  it("praises a right pick and records a recall miss without a chosen option", () => {
    const onComplete = vi.fn();
    const { rerender } = render(<DebriefQuizCard items={[choice]} onComplete={onComplete} />);
    fireEvent.click(screen.getByRole("button", { name: "تعبان" }));
    expect(screen.getByText("صحيح!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "أنهِ الاختبار" }));
    expect(onComplete).toHaveBeenLastCalledWith([{ english: "tired", arabic: "تعبان", correct: true }]);

    rerender(<DebriefQuizCard key="recall" items={[recall]} onComplete={onComplete} />);
    fireEvent.click(screen.getByRole("button", { name: "اعرض المعنى" }));
    fireEvent.click(screen.getByRole("button", { name: "ليس بعد" }));
    fireEvent.click(screen.getByRole("button", { name: "أنهِ الاختبار" }));
    expect(onComplete).toHaveBeenLastCalledWith([{ english: "late", arabic: "متأخر", correct: false }]);
  });

  it("shows the result once finished, and nothing with no words", () => {
    const { rerender, container } = render(
      <DebriefQuizCard
        items={[choice, recall]}
        outcomes={[
          { english: "tired", arabic: "تعبان", correct: true },
          { english: "late", arabic: "متأخر", correct: false },
        ]}
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByTestId("debrief-quiz-summary")).toHaveTextContent("الاختبار: 1 من 2 صحيحة");
    expect(screen.getByLabelText("عرفتها")).toBeInTheDocument();
    expect(screen.getByLabelText("فاتتك")).toBeInTheDocument();

    rerender(<DebriefQuizCard items={[]} onComplete={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
