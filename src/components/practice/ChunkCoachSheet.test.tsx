import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { ChunkCoachSheet } from "./ChunkCoachSheet";

type OnComplete = (blob: Blob | null, reason: string, durationMs: number) => void;
const start = vi.fn<(options: { maxDurationMs: number; onComplete: OnComplete }) => Promise<void>>();
vi.mock("@/hooks/useMonologueRecorder", () => ({
  useMonologueRecorder: () => ({ start, stop: vi.fn(), isRecording: false, elapsedMs: 0, level: 0, failed: null }),
}));

const good = {
  transcript: "I look forward to see you", used: true, understandable: true, verdict_ar: "جملة حلوة",
  better: "I look forward to seeing you", better_ar: "متحمس أشوفك", note_ar: "بعد to حط ing",
};

let cleanup: () => void;
let backend: SupabaseBackend;
const onClose = vi.fn();

beforeEach(() => {
  start.mockReset().mockResolvedValue();
  const harness = renderWithProviders(
    <ChunkCoachSheet phrase={{ english: "look forward to", arabic: "متحمس لـ", line: "I look forward to it." }} onClose={onClose} />,
    { persona: "free", seed: (b) => void b.stubFunction("learner-tools", good) },
  );
  ({ cleanup, backend } = harness);
});
afterEach(() => cleanup());

const send = (text: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "جملتك بالإنجليزية" }), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "صحّح جملتي" }));
};

describe("ChunkCoachSheet", () => {
  it("sends a typed sentence with its phrase and shows the correction", async () => {
    send("I look forward to see you");
    expect(await screen.findByText("I look forward to seeing you")).toBeInTheDocument();
    expect(screen.getByText("بعد to حط ing")).toBeInTheDocument();
    expect(backend.lastCallTo("learner-tools")?.body).toMatchObject({
      action: "chunk_coach", phrase: "look forward to", line: "I look forward to it.", text: "I look forward to see you",
    });
    fireEvent.click(screen.getByRole("button", { name: "جملة أخرى" }));
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("sends a spoken sentence as audio", async () => {
    fireEvent.click(screen.getByRole("button", { name: "قل جملتك" }));
    act(() => start.mock.calls[0][0].onComplete(new Blob(["take"], { type: "audio/webm" }), "manual", 3000));
    await waitFor(() => expect(backend.lastCallTo("learner-tools")?.body).toMatchObject({ audioBase64: btoa("take"), mimeType: "audio/webm" }));
    expect(await screen.findByText("جملة حلوة")).toBeInTheDocument();
  });

  it("says when nothing was heard, and sends nothing", () => {
    fireEvent.click(screen.getByRole("button", { name: "قل جملتك" }));
    act(() => start.mock.calls[0][0].onComplete(null, "no-audio", 3000));
    expect(screen.getByRole("alert")).toHaveTextContent("لم نسمعك");
    expect(backend.callsTo("learner-tools")).toHaveLength(0);
  });

  it("points out a sentence without the phrase", async () => {
    backend.stubFunction("learner-tools", { ...good, used: false });
    send("I want to see you");
    expect(await screen.findByText("لم تستعمل العبارة نفسها هذه المرة.")).toBeInTheDocument();
  });

  it("keeps the sentence when the coach fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    backend.stubFunctionFailure("learner-tools", 502, { error: "tool_failed" });
    send("I look forward to it");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("I look forward to it");
  });
});
