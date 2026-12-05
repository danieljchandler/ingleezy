import { describe, expect, it } from "vitest";
import { isOnScreenLine, screenTextFor, splitTranscriptLines } from "./onScreenText";

const spoken = { id: "s1", english: "Hi there", arabic: "هلا", translation: "", tokens: [], startMs: 1000, endMs: 2000 };
const overlayEn = {
  id: "o1",
  english: "POV: your first day",
  arabic: "أول يوم لك",
  translation: "",
  tokens: [],
  source: "on_screen",
  startMs: 0,
  endMs: 900,
};
const overlayAr = { id: "o2", arabic: "يوم الجمعة", translation: "Friday", tokens: [], segmentType: "text_overlay", needs_review: true };

describe("onScreenText", () => {
  it("tells an overlay from speech by either tag", () => {
    expect(isOnScreenLine(overlayEn)).toBe(true);
    expect(isOnScreenLine(overlayAr)).toBe(true);
    expect(isOnScreenLine(spoken)).toBe(false);
    expect(isOnScreenLine(null)).toBe(false);
  });

  it("splits the transcript into what was said and what was shown", () => {
    const { spoken: said, onScreen } = splitTranscriptLines([spoken, overlayEn, overlayAr]);
    expect(said.map((l) => l.id)).toEqual(["s1"]);
    expect(onScreen.map((l) => l.id)).toEqual(["o1", "o2"]);
    expect(splitTranscriptLines(null)).toEqual({ spoken: [], onScreen: [] });
  });

  it("shows an English overlay with its Arabic explanation, and keeps bridged Arabic the other way", () => {
    const lines = screenTextFor({ transcript_lines: [spoken, overlayEn, overlayAr] });
    expect(lines).toEqual([
      { id: "o1", text: "POV: your first day", lang: "en", translation: "أول يوم لك", startSeconds: 0, endSeconds: 0.9, confidence: undefined },
      { id: "o2", text: "يوم الجمعة", lang: "ar", translation: "Friday", startSeconds: undefined, endSeconds: undefined, confidence: "low" },
    ]);
  });

  it("prefers a visual timeline over the transcript so a caption is not shown twice", () => {
    const lines = screenTextFor({
      visual_timeline: [
        { text: "Wait for it", translation: "انتظر", startSeconds: 2, endSeconds: 4, confidence: "high" },
        { text: "" },
        null,
      ],
      transcript_lines: [overlayEn],
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ text: "Wait for it", lang: "en", translation: "انتظر", startSeconds: 2, confidence: "high" });
  });

  it("returns nothing for a missing video", () => {
    expect(screenTextFor(null)).toEqual([]);
    expect(screenTextFor({ transcript_lines: "nope" })).toEqual([]);
  });
});
