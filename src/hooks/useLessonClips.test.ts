import { waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useLessonClips } from "./useLessonClips";

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

const TAUGHT = ["receipt"];
const video = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: id,
  published: true,
  source: "native",
  dialect: "Gulf",
  created_at: "2026-12-01T00:00:00Z",
  transcript_lines: [{ id: "1", english: "Keep the receipt", translation: "احتفظ بالإيصال", startMs: 1000, endMs: 3000 }],
  ...over,
});

it("offers only published English clips", async () => {
  const { result, ...harness } = renderHookWithProviders(() => useLessonClips(TAUGHT), {
    persona: "free",
    seed: ({ db }) => db.seed("discover_videos", [video("yes"), video("draft", { published: false }), video("arabic", { source: "library" })]),
  });
  cleanup = harness.cleanup;
  await waitFor(() => expect(result.current).toHaveLength(1));
  expect(result.current[0].video.id).toBe("yes");
});
