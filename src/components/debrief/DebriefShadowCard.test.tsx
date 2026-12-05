import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DebriefShadowCard } from "./DebriefShadowCard";
import type { ClipVideo, ShadowLine } from "@/lib/videoDebrief";

/**
 * One line to say after the speaker. What the tutor hears about is the best
 * take, and a line finished with no take is reported as skipped, not as zero.
 */

const extract = vi.fn();
vi.mock("@/lib/vocabularyAudioContext", () => ({
  extractAudioClipFromUrl: (...a: unknown[]) => extract(...a),
}));

type PanelProps = { clip: { locale: string }; nativeClipWav: Blob | null; onClose: () => void; onResult: (r: unknown) => void };
let panel: PanelProps | null = null;
vi.mock("@/components/pronunciation/LineShadowPanel", () => ({
  LineShadowPanel: (props: PanelProps) => {
    panel = props;
    return <div data-testid="shadow-panel">{props.nativeClipWav ? "with native" : "no native"}</div>;
  },
}));

const LINE: ShadowLine = { lineId: "l4", lineNumber: 4, english: "See you later!", translation: "أشوفك!", startMs: 1000, endMs: 3000 };
const VIDEO: ClipVideo = { title: "Café", dialect: "Gulf", platform: "tiktok", embed_url: null, source_url: null };

beforeEach(() => {
  panel = null;
  extract.mockReset();
  extract.mockResolvedValue(new Blob(["wav"]));
});

describe("DebriefShadowCard", () => {
  it("reports the best of several takes", async () => {
    const onDone = vi.fn();
    render(<DebriefShadowCard line={LINE} video={VIDEO} audioUrl="https://cdn.test/a.mp3" onDone={onDone} />);

    await waitFor(() => expect(screen.getByTestId("shadow-panel")).toHaveTextContent("with native"));
    expect(extract).toHaveBeenCalledWith("https://cdn.test/a.mp3", 1000, 3000);
    expect(panel?.clip.locale).toBe("en-US");

    panel!.onResult({ overall: 60, recognizedText: "see you" });
    panel!.onResult({ overall: 85, recognizedText: "see you later" });
    panel!.onResult({ overall: 70, recognizedText: "see ya" });
    fireEvent.click(screen.getByRole("button", { name: /انتهيت من هذه الجملة/ }));

    expect(onDone).toHaveBeenCalledWith({ lineNumber: 4, english: "See you later!", score: 85, heard: "see you later" });
  });

  it("plays without the native clip when it cannot be cut", async () => {
    extract.mockRejectedValue(new Error("decode"));
    render(<DebriefShadowCard line={LINE} video={VIDEO} audioUrl="https://cdn.test/a.mp3" onDone={vi.fn()} />);
    await waitFor(() => expect(extract).toHaveBeenCalled());
    expect(screen.getByTestId("shadow-panel")).toHaveTextContent("no native");
  });

  it("shows the line with a skip when it cannot play, and reports a skip", () => {
    const onDone = vi.fn();
    render(<DebriefShadowCard line={LINE} video={VIDEO} audioUrl={null} onDone={onDone} />);
    expect(screen.getByText("لا يمكن تشغيل مقطع هذه الجملة هنا.")).toBeInTheDocument();
    expect(screen.getByText("أشوفك!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /تخطَّ هذه الجملة/ }));
    expect(onDone).toHaveBeenCalledWith({ lineNumber: 4, english: "See you later!", score: null, heard: undefined });
    expect(extract).not.toHaveBeenCalled();
  });

  it("shows the result once done", () => {
    const { rerender } = render(
      <DebriefShadowCard line={LINE} video={VIDEO} audioUrl="x" outcome={{ lineNumber: 4, english: "See you later!", score: 84.6 }} onDone={vi.fn()} />,
    );
    expect(screen.getByTestId("debrief-shadow-summary")).toHaveTextContent("85/100");
    rerender(
      <DebriefShadowCard line={LINE} video={VIDEO} audioUrl="x" outcome={{ lineNumber: 4, english: "See you later!", score: null }} onDone={vi.fn()} />,
    );
    expect(screen.getByTestId("debrief-shadow-summary")).toHaveTextContent("تخطّيتها");
    expect(extract).not.toHaveBeenCalled();
  });
});
