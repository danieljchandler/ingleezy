import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useWordClips } from "./useWordClips";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aDiscoverVideo, aUserVocabulary, videoId, vocabId } from "@/test/support/factories";

/**
 * What Word Clips reads: published English clips in the learner's dialect, and
 * the words already saved. The picking itself is tested in lib/wordClips.
 */

const clip = (i: number, words: Array<[string, string]>, over: Record<string, unknown> = {}) =>
  aDiscoverVideo({
    id: videoId(i),
    source: "native",
    transcript_lines: words.map(([english, arabic], n) => ({
      id: `l${n}`,
      english: `Look at the ${english} today`,
      arabic: `شوف ${arabic} اليوم`,
      startMs: n * 5000,
      endMs: n * 5000 + 4000,
      tokens: [],
    })),
    vocabulary: words.map(([english, arabic]) => ({ english, arabic })),
    ...over,
  });

describe("useWordClips", () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it("teaches from published English clips in the dialect, without the words already saved", async () => {
    const rendered = renderHookWithProviders(() => useWordClips(), {
      persona: "free",
      seed: (backend) => {
        backend.db.seed("discover_videos", [
          clip(0, [["traffic", "زحمة"], ["market", "سوق"]]),
          clip(1, [["kitchen", "مطبخ"]], { published: false }),
          clip(2, [["engine", "محرك"]], { source: "hakiya" }),
          clip(3, [["window", "شباك"]], { dialect: "Egyptian" }),
        ]);
        backend.db.seed("user_vocabulary", [aUserVocabulary({ id: vocabId(0), word_english: "market" })]);
      },
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isLoading).toBe(false));
    expect(rendered.result.current.words.map((w) => w.word)).toEqual(["traffic"]);
    expect(rendered.result.current.videos.get(videoId(0))?.title).toBeTruthy();
    expect(rendered.result.current.isError).toBe(false);
  });

  it("reports a failed read instead of an empty list", async () => {
    const rendered = renderHookWithProviders(() => useWordClips(), {
      persona: "free",
      seed: (backend) => backend.db.failAlways("discover_videos", 400),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isError).toBe(true));
    expect(rendered.result.current.isLoading).toBe(false);
  });
});
