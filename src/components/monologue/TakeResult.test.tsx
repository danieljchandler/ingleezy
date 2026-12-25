import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MonologueResult } from "@/lib/monologueTasks";
import { TakeResult } from "./TakeResult";

const result = (over: Partial<MonologueResult> = {}): MonologueResult => ({
  attemptId: "a",
  transcript: "I go to market",
  timingsAvailable: true,
  metrics: {
    durationSec: 42, wordCount: 50, wordsPerMinute: 71.4, fillerCount: 1, repetitionCount: 0,
    pauseCount: 6, longPauseCount: 1, pausesPerMinute: 8.6, meanRunWords: 7,
  },
  feedback: {
    praise_ar: "فكرتك واضحة",
    corrections: [{ said: "I go to market", better: "I went to the market", kind: "verb_tense", note_ar: "عن أمس" }],
    better_version: "I went to the market.",
    better_version_ar: "رحت السوق",
  },
  ...over,
});

describe("TakeResult", () => {
  it("shows the figures, the fix and the better version", () => {
    render(<TakeResult result={result()} before={null} />);
    expect(screen.getByText("71")).toBeInTheDocument();
    expect(screen.getByText("0:42")).toBeInTheDocument();
    expect(screen.getByText("I went to the market")).toBeInTheDocument();
    expect(screen.getByText("I went to the market.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("sets this take beside the one before", () => {
    render(<TakeResult result={result()} before={{ wordsPerMinute: 50, wordCount: 30, pausesPerMinute: 8 }} />);
    const rate = within(screen.getByRole("table")).getByRole("row", { name: /كلمات في الدقيقة/ });
    expect(rate).toHaveTextContent("50");
    expect(rate).toHaveTextContent("أحسن");
  });

  it("says pauses were not measured instead of showing none", () => {
    const { metrics } = result();
    render(<TakeResult result={result({ timingsAvailable: false, metrics: { ...metrics, pauseCount: null } })} before={null} />);
    expect(screen.queryByText("وقفات")).toBeNull();
    expect(screen.getByText("لم نستطع قياس الوقفات في هذا التسجيل.")).toBeInTheDocument();
  });

  it("tells a short take from a correction that failed", () => {
    const { rerender } = render(<TakeResult result={result({ feedback: null })} before={null} />);
    expect(screen.getByText(/لم نستطع تصحيح كلامك/)).toBeInTheDocument();
    rerender(<TakeResult result={result({ feedback: null, metrics: { ...result().metrics, wordCount: 3 } })} before={null} />);
    expect(screen.getByText(/قلت كلمات قليلة/)).toBeInTheDocument();
  });
});
