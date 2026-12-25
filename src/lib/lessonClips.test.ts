import { describe, expect, it } from "vitest";
import { MAX_LESSON_CLIPS, pickLessonClips } from "./lessonClips";
import type { ClipVideo } from "./wordClips";

const clip = (id: string, ...lines: string[]) =>
  ({
    id,
    title: id,
    transcript_lines: lines.map((english, i) => ({ id: `${id}-${i}`, english, translation: "ترجمة", startMs: i * 3000 + 1000, endMs: i * 3000 + 3000 })),
  }) as unknown as ClipVideo;

const found = (clips: ClipVideo[], taught: string[], max?: number) => pickLessonClips(clips, taught, max).map((c) => [c.video.id, c.taught]);

describe("finding a lesson's words in real clips", () => {
  it("finds a phrase in a row, whatever its punctuation", () => {
    expect(found([clip("v", "So, can I have a coffee?")], ["Can I have…?"])).toEqual([["v", "Can I have…?"]]);
    expect(found([clip("v", "I have what I can")], ["Can I have…?"])).toEqual([]);
  });

  it("prefers the phrase to a single word in the same clip", () => {
    expect(found([clip("v", "A receipt.", "Here is your change, keep the receipt")], ["receipt", "keep the receipt"])).toEqual([["v", "keep the receipt"]]);
  });

  it("does not call a small word on its own a match", () => {
    expect(found([clip("v", "and the")], ["the"])).toEqual([]);
  });

  it("shows different phrases before a second clip of the same one, and stops at the limit", () => {
    const clips = [clip("a", "nice receipt"), clip("b", "my receipt"), clip("c", "a doorbell")];
    expect(found(clips, ["receipt", "doorbell"], 2)).toEqual([["a", "receipt"], ["c", "doorbell"]]);
    expect(pickLessonClips(Array.from({ length: 9 }, (_, i) => clip(`${i}`, "receipt")), ["receipt"])).toHaveLength(MAX_LESSON_CLIPS);
  });

  it("skips a clip with no transcript or no times", () => {
    const untimed = { id: "u", transcript_lines: [{ english: "receipt" }] } as unknown as ClipVideo;
    expect(pickLessonClips([{ id: "n", transcript_lines: null } as unknown as ClipVideo, untimed], ["receipt"])).toEqual([]);
  });
});
